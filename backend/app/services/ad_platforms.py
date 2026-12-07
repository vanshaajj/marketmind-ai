"""OAuth and reporting adapters for Meta, LinkedIn, and Google Ads."""

import base64
import hashlib
import os
import secrets
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any
from urllib.parse import urlencode

import httpx
from cryptography.fernet import Fernet, InvalidToken
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.models.entities import AdPlatformAppConfig, AdPlatformConnection


class AdPlatformError(RuntimeError):
    """A provider configuration, authorization, or API request failed."""


def encryption_key_ready(settings: Settings) -> bool:
    if _is_strong_secret(settings.secret_key):
        return True
    key_path = _encryption_key_path(settings)
    return key_path.is_file() and len(key_path.read_text(encoding="utf-8").strip()) >= 32


def initialize_local_encryption_key(settings: Settings) -> bool:
    """Create a stable per-user key for local development when none is configured."""
    if encryption_key_ready(settings):
        return True
    if settings.app_env.lower() not in {"development", "dev", "local"}:
        return False
    key_path = _encryption_key_path(settings)
    key_path.parent.mkdir(parents=True, exist_ok=True)
    try:
        descriptor = os.open(str(key_path), os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    except FileExistsError:
        return encryption_key_ready(settings)
    with os.fdopen(descriptor, "w", encoding="utf-8") as key_file:
        key_file.write(secrets.token_urlsafe(48))
        key_file.flush()
        os.fsync(key_file.fileno())
    os.chmod(key_path, 0o600)
    return encryption_key_ready(settings)


def _is_strong_secret(secret: str) -> bool:
    return len(secret) >= 32 and not any(
        marker in secret.lower()
        for marker in ("change-this", "dev-only", "replace-with", "your-secret", "example")
    )


def _encryption_key_path(settings: Settings) -> Path:
    if settings.ad_token_encryption_key_file:
        return Path(settings.ad_token_encryption_key_file).expanduser()
    if os.name == "nt":
        local_app_data = os.environ.get("LOCALAPPDATA", str(Path.home() / "AppData" / "Local"))
        return Path(local_app_data) / "MarketMind" / "ad-token-encryption.key"
    return Path.home() / ".local" / "share" / "marketmind" / "ad-token-encryption.key"


def provider_runtime_settings(provider: str, db: Session, settings: Settings) -> Settings:
    """Overlay locally stored encrypted OAuth app credentials on environment settings."""
    config = db.scalar(select(AdPlatformAppConfig).where(AdPlatformAppConfig.provider == provider))
    if config is None:
        return settings
    client_fields = {
        "meta": ("meta_app_id", "meta_app_secret"),
        "linkedin": ("linkedin_client_id", "linkedin_client_secret"),
        "google": ("google_client_id", "google_client_secret"),
    }
    client_id_field, client_secret_field = client_fields[provider]
    updates: dict[str, Any] = {
        client_id_field: config.client_id,
        client_secret_field: decrypt_token(config.client_secret_encrypted, settings),
    }
    if provider == "google" and config.developer_token_encrypted:
        updates["google_ads_developer_token"] = decrypt_token(config.developer_token_encrypted, settings)
    if provider == "linkedin" and config.redirect_uri:
        updates["linkedin_redirect_uri"] = config.redirect_uri
    return settings.model_copy(update=updates)


def _client_credentials(provider: str, settings: Settings) -> tuple[str, str]:
    values = {
        "meta": (settings.meta_app_id, settings.meta_app_secret),
        "linkedin": (settings.linkedin_client_id, settings.linkedin_client_secret),
        "google": (settings.google_client_id, settings.google_client_secret),
    }
    client_id, client_secret = values[provider]
    if not client_id or not client_secret:
        raise AdPlatformError(f"{provider.title()} OAuth is not configured. Save the client ID and secret in its setup card.")
    if not encryption_key_ready(settings):
        raise AdPlatformError("The local token-encryption key is unavailable. Restart the backend and check its local data-folder permissions.")
    return client_id, client_secret


def _cipher(settings: Settings) -> Fernet:
    if _is_strong_secret(settings.secret_key):
        secret = settings.secret_key
    else:
        key_path = _encryption_key_path(settings)
        if not key_path.is_file():
            raise AdPlatformError("Local token-encryption key is missing. Restart the backend to initialize it.")
        secret = key_path.read_text(encoding="utf-8").strip()
        if len(secret) < 32:
            raise AdPlatformError("Local token-encryption key is invalid.")
    key = base64.urlsafe_b64encode(hashlib.sha256(secret.encode()).digest())
    return Fernet(key)


def encrypt_token(token: str, settings: Settings) -> str:
    return _cipher(settings).encrypt(token.encode()).decode()


def decrypt_token(token: str, settings: Settings) -> str:
    try:
        return _cipher(settings).decrypt(token.encode()).decode()
    except InvalidToken as exc:
        raise AdPlatformError("Could not decrypt saved provider credentials. Ensure the encryption key has not changed.") from exc


def callback_url(provider: str, settings: Settings) -> str:
    if provider == "linkedin" and settings.linkedin_redirect_uri:
        return settings.linkedin_redirect_uri
    return f"{settings.oauth_callback_base_url.rstrip('/')}/api/integrations/{provider}/callback"


def authorization_url(provider: str, state: str, settings: Settings) -> str:
    client_id, _ = _client_credentials(provider, settings)
    redirect_uri = callback_url(provider, settings)
    options: dict[str, Any]
    if provider == "meta":
        options = {
            "client_id": client_id,
            "redirect_uri": redirect_uri,
            "response_type": "code",
            "state": state,
            "scope": "ads_read,ads_management",
        }
        return f"https://www.facebook.com/{settings.meta_graph_version}/dialog/oauth?{urlencode(options)}"
    if provider == "linkedin":
        options = {
            "response_type": "code",
            "client_id": client_id,
            "redirect_uri": redirect_uri,
            "state": state,
            "scope": "r_ads_reporting r_ads rw_ads",
        }
        return f"https://www.linkedin.com/oauth/v2/authorization?{urlencode(options)}"
    options = {
        "client_id": client_id,
        "redirect_uri": redirect_uri,
        "response_type": "code",
        "state": state,
        "scope": "https://www.googleapis.com/auth/adwords",
        "access_type": "offline",
        "prompt": "consent",
        "include_granted_scopes": "true",
    }
    return f"https://accounts.google.com/o/oauth2/v2/auth?{urlencode(options)}"


def _headers(provider: str, token: str, settings: Settings) -> dict[str, str]:
    headers = {"Authorization": f"Bearer {token}"}
    if provider == "linkedin":
        headers.update({
            "LinkedIn-Version": settings.linkedin_api_version,
            "X-Restli-Protocol-Version": "2.0.0",
        })
    if provider == "google":
        if not settings.google_ads_developer_token:
            raise AdPlatformError("Google Ads requires a developer token. Save it in the Google Ads setup card.")
        headers["developer-token"] = settings.google_ads_developer_token
        if settings.google_ads_login_customer_id:
            headers["login-customer-id"] = settings.google_ads_login_customer_id.replace("-", "")
    return headers


async def _request(
    method: str,
    url: str,
    *,
    provider: str,
    token: str | None = None,
    settings: Settings,
    **kwargs: Any,
) -> Any:
    headers = kwargs.pop("headers", {})
    if token:
        headers.update(_headers(provider, token, settings))
    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.request(method, url, headers=headers, **kwargs)
    except httpx.HTTPError as exc:
        raise AdPlatformError(f"{provider.title()} API request failed: {type(exc).__name__}.") from exc
    if response.is_error:
        raise AdPlatformError(
            f"{provider.title()} API returned HTTP {response.status_code}: {response.text[:400]}"
        )
    if response.status_code == 204:
        return {}
    try:
        return response.json()
    except ValueError as exc:
        raise AdPlatformError(f"{provider.title()} API returned an invalid response.") from exc


async def exchange_code(provider: str, code: str, settings: Settings) -> dict[str, Any]:
    client_id, client_secret = _client_credentials(provider, settings)
    redirect_uri = callback_url(provider, settings)
    if provider == "meta":
        token_data = await _request(
            "GET",
            f"https://graph.facebook.com/{settings.meta_graph_version}/oauth/access_token",
            provider=provider,
            settings=settings,
            params={
                "client_id": client_id,
                "client_secret": client_secret,
                "redirect_uri": redirect_uri,
                "code": code,
            },
        )
        return await _request(
            "GET",
            f"https://graph.facebook.com/{settings.meta_graph_version}/oauth/access_token",
            provider=provider,
            settings=settings,
            params={
                "grant_type": "fb_exchange_token",
                "client_id": client_id,
                "client_secret": client_secret,
                "fb_exchange_token": token_data["access_token"],
            },
        )
    if provider == "linkedin":
        return await _request(
            "POST",
            "https://www.linkedin.com/oauth/v2/accessToken",
            provider=provider,
            settings=settings,
            headers={"Content-Type": "application/x-www-form-urlencoded"},
            data={
                "grant_type": "authorization_code",
                "code": code,
                "redirect_uri": redirect_uri,
                "client_id": client_id,
                "client_secret": client_secret,
            },
        )
    return await _request(
        "POST",
        "https://oauth2.googleapis.com/token",
        provider=provider,
        settings=settings,
        data={
            "grant_type": "authorization_code",
            "code": code,
            "redirect_uri": redirect_uri,
            "client_id": client_id,
            "client_secret": client_secret,
        },
    )


async def _google_search(customer_id: str, query: str, token: str, settings: Settings) -> list[dict[str, Any]]:
    result = await _request(
        "POST",
        f"https://googleads.googleapis.com/{settings.google_ads_api_version}/customers/{customer_id}/googleAds:search",
        provider="google",
        token=token,
        settings=settings,
        json={"query": query},
    )
    return result.get("results", [])


async def list_provider_accounts(provider: str, token: str, settings: Settings) -> list[dict[str, Any]]:
    if provider == "meta":
        response = await _request(
            "GET",
            f"https://graph.facebook.com/{settings.meta_graph_version}/me/adaccounts",
            provider=provider,
            token=token,
            settings=settings,
            params={"fields": "id,account_id,name,currency,account_status", "limit": 100},
        )
        return [
            {"id": account["id"], "name": account.get("name") or account["id"], "currency": account.get("currency")}
            for account in response.get("data", [])
        ]
    if provider == "linkedin":
        response = await _request(
            "GET",
            "https://api.linkedin.com/rest/adAccounts",
            provider=provider,
            token=token,
            settings=settings,
            params={"q": "search", "search.type": "BUSINESS", "pageSize": 100},
        )
        return [
            {"id": str(account["id"]), "name": account.get("name") or str(account["id"]), "currency": account.get("currency")}
            for account in response.get("elements", [])
        ]
    if not settings.google_ads_developer_token:
        raise AdPlatformError("Google Ads requires a developer token. Save it in the Google Ads setup card.")
    response = await _request(
        "GET",
        f"https://googleads.googleapis.com/{settings.google_ads_api_version}/customers:listAccessibleCustomers",
        provider=provider,
        token=token,
        settings=settings,
    )
    accounts = []
    for resource_name in response.get("resourceNames", []):
        customer_id = resource_name.rsplit("/", 1)[-1]
        rows = await _google_search(
            customer_id,
            "SELECT customer.id, customer.descriptive_name, customer.currency_code FROM customer LIMIT 1",
            token,
            settings,
        )
        customer = rows[0].get("customer", {}) if rows else {}
        accounts.append({
            "id": customer_id,
            "name": customer.get("descriptiveName") or customer_id,
            "currency": customer.get("currencyCode"),
        })
    return accounts


async def refresh_provider_token(connection: AdPlatformConnection, settings: Settings) -> str:
    if connection.provider not in {"google", "linkedin"}:
        raise AdPlatformError(f"{connection.provider.title()} does not support refresh tokens in this integration.")
    if not connection.refresh_token_encrypted:
        raise AdPlatformError(
            f"{connection.provider.title()} access expired. Disconnect and reconnect the account."
        )
    client_id, client_secret = _client_credentials(connection.provider, settings)
    refresh_token = decrypt_token(connection.refresh_token_encrypted, settings)
    endpoint = (
        "https://oauth2.googleapis.com/token"
        if connection.provider == "google"
        else "https://www.linkedin.com/oauth/v2/accessToken"
    )
    data = await _request(
        "POST",
        endpoint,
        provider=connection.provider,
        settings=settings,
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        data={
            "grant_type": "refresh_token",
            "refresh_token": refresh_token,
            "client_id": client_id,
            "client_secret": client_secret,
        },
    )
    connection.access_token_encrypted = encrypt_token(data["access_token"], settings)
    connection.token_expires_at = datetime.now(timezone.utc) + timedelta(seconds=int(data.get("expires_in", 3600)))
    if data.get("refresh_token"):
        connection.refresh_token_encrypted = encrypt_token(data["refresh_token"], settings)
    return data["access_token"]


async def sync_campaigns(connection: AdPlatformConnection, token: str, settings: Settings) -> list[dict[str, Any]]:
    provider = connection.provider
    if provider == "meta":
        response = await _request(
            "GET",
            f"https://graph.facebook.com/{settings.meta_graph_version}/{connection.external_account_id}/campaigns",
            provider=provider,
            token=token,
            settings=settings,
            params={
                "fields": "id,name,status,objective,daily_budget,lifetime_budget,insights.date_preset(last_30d){impressions,clicks,spend,actions,action_values}",
                "limit": 100,
            },
        )
        campaigns = response.get("data", [])
        return [_normalize_meta_campaign(item) for item in campaigns]
    if provider == "linkedin":
        account_urn = f"urn:li:sponsoredAccount:{connection.external_account_id}"
        response = await _request(
            "GET",
            "https://api.linkedin.com/rest/adCampaigns",
            provider=provider,
            token=token,
            settings=settings,
            params={"q": "search", "search.account": f"List({account_urn})", "pageSize": 100},
        )
        campaigns = response.get("elements", [])
        metrics = await _linkedin_analytics(account_urn, token, settings)
        return [_normalize_linkedin_campaign(item, metrics) for item in campaigns]

    customer_id = connection.external_account_id
    query = (
        "SELECT campaign.id, campaign.name, campaign.status, campaign.advertising_channel_type, "
        "campaign_budget.amount_micros, metrics.impressions, metrics.clicks, metrics.cost_micros, "
        "metrics.conversions, metrics.all_conversions_value "
        "FROM campaign WHERE segments.date DURING LAST_30_DAYS"
    )
    rows = await _google_search(customer_id, query, token, settings)
    grouped: dict[str, dict[str, Any]] = {}
    for row in rows:
        campaign = row.get("campaign", {})
        campaign_id = str(campaign.get("id", ""))
        if not campaign_id:
            continue
        item = grouped.setdefault(campaign_id, {
            "id": campaign_id,
            "name": campaign.get("name") or campaign_id,
            "status": campaign.get("status", "UNKNOWN"),
            "objective": campaign.get("advertisingChannelType"),
            "budget_amount": None,
            "metrics": {"impressions": 0, "clicks": 0, "spend": 0, "conversions": 0, "revenue": 0},
        })
        budget = row.get("campaignBudget", {}).get("amountMicros")
        if budget is not None:
            item["budget_amount"] = int(budget) / 1_000_000
        metrics = row.get("metrics", {})
        item["metrics"]["impressions"] += int(metrics.get("impressions", 0))
        item["metrics"]["clicks"] += int(metrics.get("clicks", 0))
        item["metrics"]["spend"] += int(metrics.get("costMicros", 0)) / 1_000_000
        item["metrics"]["conversions"] += float(metrics.get("conversions", 0))
        item["metrics"]["revenue"] += float(metrics.get("allConversionsValue", 0))
    for item in grouped.values():
        item["metrics"] = _finish_metrics(item["metrics"])
    return list(grouped.values())


async def _linkedin_analytics(account_urn: str, token: str, settings: Settings) -> dict[str, dict[str, Any]]:
    today = date.today()
    start = today - timedelta(days=30)
    date_range = (
        f"(start:(year:{start.year},month:{start.month},day:{start.day}),"
        f"end:(year:{today.year},month:{today.month},day:{today.day}))"
    )
    response = await _request(
        "GET",
        "https://api.linkedin.com/rest/adAnalytics",
        provider="linkedin",
        token=token,
        settings=settings,
        params={
            "q": "analytics",
            "pivot": "CAMPAIGN",
            "accounts": f"List({account_urn})",
            "dateRange": date_range,
            "timeGranularity": "ALL",
            "fields": "pivotValues,impressions,clicks,costInLocalCurrency,externalWebsiteConversions",
        },
    )
    output = {}
    for row in response.get("elements", []):
        campaign_urn = (row.get("pivotValues") or [""])[0]
        campaign_id = campaign_urn.rsplit(":", 1)[-1]
        metrics = {
            "impressions": int(row.get("impressions", 0)),
            "clicks": int(row.get("clicks", 0)),
            "spend": float(row.get("costInLocalCurrency", 0)),
            "conversions": float(row.get("externalWebsiteConversions", 0)),
            "revenue": 0,
        }
        output[campaign_id] = _finish_metrics(metrics)
    return output


def _normalize_meta_campaign(item: dict[str, Any]) -> dict[str, Any]:
    insights = (item.get("insights") or {}).get("data", [])
    row = insights[0] if insights else {}
    conversions = 0.0
    for action in row.get("actions", []):
        if action.get("action_type") in {"purchase", "lead", "complete_registration", "offsite_conversion.fb_pixel_purchase"}:
            conversions += float(action.get("value", 0))
    revenue = 0.0
    for action in row.get("action_values", []):
        if action.get("action_type") in {"purchase", "offsite_conversion.fb_pixel_purchase"}:
            revenue += float(action.get("value", 0))
    metrics = _finish_metrics({
        "impressions": int(row.get("impressions", 0)),
        "clicks": int(row.get("clicks", 0)),
        "spend": float(row.get("spend", 0)),
        "conversions": conversions,
        "revenue": revenue,
    })
    return {
        "id": item["id"],
        "name": item.get("name") or item["id"],
        "status": item.get("status", "UNKNOWN"),
        "objective": item.get("objective"),
        "budget_amount": float(item.get("daily_budget") or item.get("lifetime_budget") or 0) / 100,
        "metrics": metrics,
    }


def _normalize_linkedin_campaign(item: dict[str, Any], analytics: dict[str, dict[str, Any]]) -> dict[str, Any]:
    campaign_id = str(item.get("id", ""))
    budget = item.get("dailyBudget") or item.get("totalBudget") or {}
    return {
        "id": campaign_id,
        "name": item.get("name") or campaign_id,
        "status": item.get("status", "UNKNOWN"),
        "objective": item.get("objectiveType"),
        "budget_amount": float(budget.get("amount", 0)) if isinstance(budget, dict) else None,
        "metrics": analytics.get(campaign_id, _finish_metrics({
            "impressions": 0, "clicks": 0, "spend": 0, "conversions": 0, "revenue": 0,
        })),
    }


def _finish_metrics(metrics: dict[str, Any]) -> dict[str, Any]:
    impressions = int(metrics.get("impressions", 0))
    clicks = int(metrics.get("clicks", 0))
    spend = float(metrics.get("spend", 0))
    conversions = float(metrics.get("conversions", 0))
    revenue = float(metrics.get("revenue", 0))
    return {
        "impressions": impressions,
        "clicks": clicks,
        "spend": round(spend, 2),
        "conversions": round(conversions, 2),
        "revenue": round(revenue, 2),
        "ctr": clicks / impressions if impressions else None,
        "cpc": spend / clicks if clicks else None,
        "cpa": spend / conversions if conversions else None,
        "roas": revenue / spend if revenue and spend else None,
    }


def diagnose_campaign(status: str, metrics: dict[str, Any]) -> list[dict[str, str]]:
    """Return transparent diagnostics from observed metrics, not predictions."""
    issues: list[dict[str, str]] = []
    normalized_status = status.upper()
    impressions = int(metrics.get("impressions") or 0)
    clicks = int(metrics.get("clicks") or 0)
    spend = float(metrics.get("spend") or 0)
    conversions = float(metrics.get("conversions") or 0)
    ctr = metrics.get("ctr")
    if normalized_status in {"PAUSED", "ARCHIVED", "REMOVED"}:
        issues.append({
            "severity": "info",
            "signal": f"Campaign status is {normalized_status.lower()}.",
            "recommendation": "Confirm this status is intentional before evaluating delivery.",
        })
    if impressions == 0 and normalized_status in {"ACTIVE", "ENABLED", "RUNNABLE"}:
        issues.append({
            "severity": "high",
            "signal": "No impressions were reported in the synced period.",
            "recommendation": "Check approval, targeting, schedule, bid strategy, and account eligibility in the ad platform.",
        })
    elif impressions >= 500 and ctr is not None and float(ctr) < 0.01:
        issues.append({
            "severity": "medium",
            "signal": f"Click-through rate is {float(ctr) * 100:.2f}% across {impressions:,} impressions.",
            "recommendation": "Test a clearer audience-to-message match and compare new creative against this baseline.",
        })
    if spend >= 25 and clicks == 0:
        issues.append({
            "severity": "high",
            "signal": f"{spend:.2f} was spent with no clicks in the synced period.",
            "recommendation": "Review targeting, creative relevance, and landing-page preview before increasing budget.",
        })
    elif clicks >= 30 and conversions == 0:
        issues.append({
            "severity": "medium",
            "signal": f"{clicks} clicks and no attributed conversions were reported.",
            "recommendation": "Verify conversion tracking first, then inspect landing-page speed, offer clarity, and form friction.",
        })
    if not issues:
        issues.append({
            "severity": "info",
            "signal": "No threshold-based delivery issue was detected in the synced metrics.",
            "recommendation": "Compare this campaign with your own historical baseline; this is not a prediction of success.",
        })
    return issues


async def update_campaign_status(
    connection: AdPlatformConnection,
    campaign_id: str,
    new_status: str,
    token: str,
    settings: Settings,
) -> None:
    provider = connection.provider
    if provider == "meta":
        await _request(
            "POST",
            f"https://graph.facebook.com/{settings.meta_graph_version}/{campaign_id}",
            provider=provider,
            token=token,
            settings=settings,
            data={"status": new_status},
        )
    elif provider == "linkedin":
        await _request(
            "PATCH",
            f"https://api.linkedin.com/rest/adCampaigns/{campaign_id}",
            provider=provider,
            token=token,
            settings=settings,
            json={"patch": {"$set": {"status": new_status}}},
        )
    else:
        customer_id = connection.external_account_id
        await _request(
            "POST",
            f"https://googleads.googleapis.com/{settings.google_ads_api_version}/customers/{customer_id}/campaigns:mutate",
            provider=provider,
            token=token,
            settings=settings,
            json={
                "operations": [{
                    "update": {
                        "resourceName": f"customers/{customer_id}/campaigns/{campaign_id}",
                        "status": new_status,
                    },
                    "updateMask": "status",
                }],
            },
        )


def safe_connection(connection: AdPlatformConnection) -> dict[str, Any]:
    return {
        "id": connection.id,
        "business_id": connection.business_id,
        "provider": connection.provider,
        "external_account_id": connection.external_account_id,
        "account_name": connection.account_name,
        "currency": connection.currency,
        "status": connection.status,
        "last_synced_at": connection.last_synced_at,
        "last_error": connection.last_error,
    }


def safe_campaign(campaign: Any) -> dict[str, Any]:
    return {
        "id": campaign.id,
        "connection_id": campaign.connection_id,
        "external_campaign_id": campaign.external_campaign_id,
        "name": campaign.name,
        "status": campaign.status,
        "objective": campaign.objective,
        "budget_amount": campaign.budget_amount,
        "currency": campaign.currency,
        "metrics": campaign.metrics,
        "diagnostics": campaign.diagnostics,
        "synced_at": campaign.synced_at,
    }
