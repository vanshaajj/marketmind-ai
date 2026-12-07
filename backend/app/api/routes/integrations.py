"""Local OAuth linking, ad campaign sync, diagnosis, and confirmed controls."""

import secrets
from datetime import datetime, timedelta, timezone
from typing import Literal
from urllib.parse import urlencode, urlparse

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import RedirectResponse
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.db.session import get_db
from app.models.entities import (
    AdCampaignSnapshot,
    AdPlatformAppConfig,
    AdPlatformConnection,
    AuditLog,
    Business,
    OAuthFlow,
)
from app.services.ad_platforms import (
    AdPlatformError,
    authorization_url,
    decrypt_token,
    diagnose_campaign,
    encryption_key_ready,
    encrypt_token,
    exchange_code,
    list_provider_accounts,
    refresh_provider_token,
    safe_campaign,
    safe_connection,
    sync_campaigns,
    update_campaign_status,
    provider_runtime_settings,
    callback_url,
)

router = APIRouter(prefix="/api/integrations", tags=["ad-platform-integrations"])
Provider = Literal["meta", "linkedin", "google"]


class CampaignStatusRequest(BaseModel):
    status: Literal["active", "paused"]
    confirmed: bool = False


class ProviderSettingsRequest(BaseModel):
    client_id: str
    client_secret: str | None = None
    developer_token: str | None = None
    redirect_uri: str | None = None


def _provider_names() -> tuple[str, ...]:
    return ("meta", "linkedin", "google")


def _provider_setup(provider: str, db: Session, settings: Settings) -> dict[str, object]:
    configured_settings = provider_runtime_settings(provider, db, settings)
    required = True
    reason = None
    try:
        from app.services.ad_platforms import _client_credentials

        _client_credentials(provider, configured_settings)
    except AdPlatformError as exc:
        required = False
        reason = str(exc)
    if provider == "google" and not configured_settings.google_ads_developer_token:
        required = False
        reason = "Google Ads developer token is required."
    redirect_uri = callback_url(provider, configured_settings)
    if provider == "linkedin" and urlparse(redirect_uri).scheme != "https":
        required = False
        reason = "LinkedIn requires a trusted HTTPS callback URL. Configure a tunnel URL ending in /api/integrations/linkedin/callback."
    return {
        "provider": provider,
        "configured": required,
        "reason": reason,
        "client_id": getattr(configured_settings, {
            "meta": "meta_app_id",
            "linkedin": "linkedin_client_id",
            "google": "google_client_id",
        }[provider]),
        "callback_url": redirect_uri,
    }


def _business_or_404(db: Session, business_id: str) -> Business:
    business = db.get(Business, business_id)
    if business is None:
        raise HTTPException(status_code=404, detail="Business profile not found.")
    return business


async def _connection_access_token(connection: AdPlatformConnection, settings: Settings) -> str:
    if connection.provider in {"google", "linkedin"} and (
        connection.token_expires_at is None
        or (
            connection.token_expires_at.replace(tzinfo=timezone.utc)
            if connection.token_expires_at.tzinfo is None
            else connection.token_expires_at
        ) <= datetime.now(timezone.utc) + timedelta(minutes=2)
    ):
        return await refresh_provider_token(connection, settings)
    return decrypt_token(connection.access_token_encrypted, settings)


@router.get("/settings")
def get_provider_settings(
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    results = []
    for provider in _provider_names():
        try:
            results.append(_provider_setup(provider, db, settings))
        except AdPlatformError as exc:
            results.append({
                "provider": provider,
                "configured": False,
                "reason": str(exc),
                "client_id": "",
                "callback_url": callback_url(provider, settings),
            })
    return {
        "encryption_key_ready": encryption_key_ready(settings),
        "local_only_warning": "Credentials are stored on this local backend. Do not expose it publicly without user authentication.",
        "providers": results,
    }


@router.put("/{provider}/settings")
def save_provider_settings(
    provider: Provider,
    payload: ProviderSettingsRequest,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    if not encryption_key_ready(settings):
        raise HTTPException(
            status_code=503,
            detail="The local token-encryption key is unavailable. Restart the backend and check its local data-folder permissions.",
        )
    client_id = payload.client_id.strip()
    if not client_id:
        raise HTTPException(status_code=422, detail="Client ID is required.")
    if provider == "linkedin":
        redirect_uri = (payload.redirect_uri or "").strip()
        if urlparse(redirect_uri).scheme != "https":
            raise HTTPException(
                status_code=422,
                detail="LinkedIn requires a trusted HTTPS callback URL ending in /api/integrations/linkedin/callback.",
            )
        if not urlparse(redirect_uri).path.endswith("/api/integrations/linkedin/callback"):
            raise HTTPException(status_code=422, detail="LinkedIn callback URL must end in /api/integrations/linkedin/callback.")

    config = db.scalar(select(AdPlatformAppConfig).where(AdPlatformAppConfig.provider == provider))
    client_secret = payload.client_secret.strip() if payload.client_secret else ""
    if not client_secret and config is None:
        raise HTTPException(status_code=422, detail="Client secret is required.")
    if provider == "google":
        developer_token = payload.developer_token.strip() if payload.developer_token else ""
        if not developer_token and not settings.google_ads_developer_token and (
            config is None or not config.developer_token_encrypted
        ):
            raise HTTPException(status_code=422, detail="Google Ads developer token is required.")
    else:
        developer_token = ""

    if config is None:
        config = AdPlatformAppConfig(
            provider=provider,
            client_id=client_id,
            client_secret_encrypted=encrypt_token(client_secret, settings),
        )
        db.add(config)
    else:
        config.client_id = client_id
        if client_secret:
            config.client_secret_encrypted = encrypt_token(client_secret, settings)
    if provider == "google" and developer_token:
        config.developer_token_encrypted = encrypt_token(developer_token, settings)
    if provider == "linkedin":
        config.redirect_uri = payload.redirect_uri.strip()
    db.add(AuditLog(
        actor="founder",
        action="ad_provider.configured",
        entity_type="ad_platform",
        details={"provider": provider},
    ))
    db.commit()
    return _provider_setup(provider, db, settings)


@router.get("/{provider}/connect")
def connect_provider(
    provider: Provider,
    business_id: str = Query(..., min_length=1),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    _business_or_404(db, business_id)
    state = secrets.token_urlsafe(32)
    try:
        configured_settings = provider_runtime_settings(provider, db, settings)
        url = authorization_url(provider, state, configured_settings)
    except AdPlatformError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    db.add(OAuthFlow(
        id=state,
        provider=provider,
        business_id=business_id,
        expires_at=datetime.now(timezone.utc) + timedelta(minutes=10),
    ))
    db.commit()
    return RedirectResponse(url, status_code=302)


@router.get("/{provider}/callback")
async def provider_callback(
    provider: Provider,
    state: str,
    code: str | None = None,
    error: str | None = None,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    flow = db.get(OAuthFlow, state)
    if (
        flow is None
        or flow.provider != provider
        or flow.used
        or (flow.expires_at.replace(tzinfo=timezone.utc) if flow.expires_at.tzinfo is None else flow.expires_at)
        < datetime.now(timezone.utc)
    ):
        raise HTTPException(status_code=400, detail="OAuth state is invalid or expired. Restart account linking.")
    flow.used = True
    db.commit()

    frontend = settings.frontend_base_url.rstrip("/") + "/integrations?"
    if error:
        return RedirectResponse(frontend + urlencode({"error": f"{provider}: authorization was declined"}))
    if not code:
        return RedirectResponse(frontend + urlencode({"error": f"{provider}: provider did not return an authorization code"}))

    try:
        configured_settings = provider_runtime_settings(provider, db, settings)
        token_data = await exchange_code(provider, code, configured_settings)
        access_token = token_data["access_token"]
        accounts = await list_provider_accounts(provider, access_token, configured_settings)
        if not accounts:
            return RedirectResponse(frontend + urlencode({"error": f"{provider}: no accessible ad accounts were found"}))
        expires_at = None
        if token_data.get("expires_in"):
            expires_at = datetime.now(timezone.utc) + timedelta(seconds=int(token_data["expires_in"]))
        for account in accounts:
            connection = db.scalar(select(AdPlatformConnection).where(
                AdPlatformConnection.business_id == flow.business_id,
                AdPlatformConnection.provider == provider,
                AdPlatformConnection.external_account_id == str(account["id"]),
            ))
            if connection is None:
                connection = AdPlatformConnection(
                    business_id=flow.business_id,
                    provider=provider,
                    external_account_id=str(account["id"]),
                    account_name=account["name"][:255],
                    currency=account.get("currency"),
                    access_token_encrypted=encrypt_token(access_token, settings),
                    refresh_token_encrypted=encrypt_token(token_data["refresh_token"], settings)
                    if token_data.get("refresh_token") else None,
                    token_expires_at=expires_at,
                    scopes=token_data.get("scope", "").split(),
                    status="connected",
                )
                db.add(connection)
            else:
                connection.account_name = account["name"][:255]
                connection.currency = account.get("currency")
                connection.access_token_encrypted = encrypt_token(access_token, settings)
                if token_data.get("refresh_token"):
                    connection.refresh_token_encrypted = encrypt_token(token_data["refresh_token"], settings)
                connection.token_expires_at = expires_at
                connection.status = "connected"
                connection.last_error = None
        db.add(AuditLog(
            business_id=flow.business_id,
            actor="founder",
            action="ad_account.connected",
            entity_type="ad_platform",
            details={"provider": provider, "account_count": len(accounts)},
        ))
        db.commit()
    except (AdPlatformError, KeyError, ValueError) as exc:
        db.rollback()
        return RedirectResponse(frontend + urlencode({"error": f"{provider}: {str(exc)[:240]}"}))

    return RedirectResponse(frontend + urlencode({"connected": provider, "business_id": flow.business_id}))


@router.get("")
def list_connections(business_id: str, db: Session = Depends(get_db)):
    _business_or_404(db, business_id)
    rows = db.scalars(select(AdPlatformConnection).where(
        AdPlatformConnection.business_id == business_id
    ).order_by(AdPlatformConnection.created_at.desc())).all()
    return [safe_connection(row) for row in rows]


@router.delete("/{connection_id}")
def disconnect(connection_id: str, db: Session = Depends(get_db)):
    connection = db.get(AdPlatformConnection, connection_id)
    if connection is None:
        raise HTTPException(status_code=404, detail="Ad account connection not found.")
    db.add(AuditLog(
        business_id=connection.business_id,
        actor="founder",
        action="ad_account.disconnected",
        entity_type="ad_platform",
        entity_id=connection.id,
        details={"provider": connection.provider, "external_account_id": connection.external_account_id},
    ))
    db.query(AdCampaignSnapshot).filter(
        AdCampaignSnapshot.connection_id == connection.id
    ).delete(synchronize_session=False)
    db.delete(connection)
    db.commit()
    return {"disconnected": True}


@router.post("/{connection_id}/sync")
async def sync_connection(
    connection_id: str,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    connection = db.get(AdPlatformConnection, connection_id)
    if connection is None:
        raise HTTPException(status_code=404, detail="Ad account connection not found.")
    try:
        configured_settings = provider_runtime_settings(connection.provider, db, settings)
        access_token = await _connection_access_token(connection, configured_settings)
        external_campaigns = await sync_campaigns(connection, access_token, configured_settings)
        synced_at = datetime.now(timezone.utc)
        for item in external_campaigns:
            snapshot = db.scalar(select(AdCampaignSnapshot).where(
                AdCampaignSnapshot.connection_id == connection.id,
                AdCampaignSnapshot.external_campaign_id == str(item["id"]),
            ))
            diagnostics = diagnose_campaign(item["status"], item["metrics"])
            if snapshot is None:
                snapshot = AdCampaignSnapshot(
                    connection_id=connection.id,
                    external_campaign_id=str(item["id"]),
                    name=item["name"][:512],
                    status=item["status"],
                    objective=item.get("objective"),
                    budget_amount=item.get("budget_amount"),
                    currency=connection.currency,
                    metrics=item["metrics"],
                    diagnostics=diagnostics,
                    synced_at=synced_at,
                )
                db.add(snapshot)
            else:
                snapshot.name = item["name"][:512]
                snapshot.status = item["status"]
                snapshot.objective = item.get("objective")
                snapshot.budget_amount = item.get("budget_amount")
                snapshot.currency = connection.currency
                snapshot.metrics = item["metrics"]
                snapshot.diagnostics = diagnostics
                snapshot.synced_at = synced_at
        connection.last_synced_at = synced_at
        connection.last_error = None
        connection.status = "connected"
        db.add(AuditLog(
            business_id=connection.business_id,
            actor="founder",
            action="ad_account.synced",
            entity_type="ad_platform",
            entity_id=connection.id,
            details={"provider": connection.provider, "campaign_count": len(external_campaigns)},
        ))
        db.commit()
        return {"synced": len(external_campaigns), "last_synced_at": synced_at}
    except AdPlatformError as exc:
        connection.status = "error"
        connection.last_error = str(exc)[:1000]
        db.commit()
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@router.get("/{connection_id}/campaigns")
def list_synced_campaigns(connection_id: str, db: Session = Depends(get_db)):
    connection = db.get(AdPlatformConnection, connection_id)
    if connection is None:
        raise HTTPException(status_code=404, detail="Ad account connection not found.")
    rows = db.scalars(select(AdCampaignSnapshot).where(
        AdCampaignSnapshot.connection_id == connection_id
    ).order_by(AdCampaignSnapshot.synced_at.desc(), AdCampaignSnapshot.name)).all()
    return [safe_campaign(row) for row in rows]


@router.post("/campaigns/{campaign_id}/status")
async def set_campaign_status(
    campaign_id: str,
    payload: CampaignStatusRequest,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    if not payload.confirmed:
        raise HTTPException(status_code=400, detail="Explicit confirmation is required before changing a live campaign.")
    campaign = db.get(AdCampaignSnapshot, campaign_id)
    if campaign is None:
        raise HTTPException(status_code=404, detail="Synced campaign not found. Sync its ad account first.")
    connection = db.get(AdPlatformConnection, campaign.connection_id)
    if connection is None:
        raise HTTPException(status_code=404, detail="Ad account connection not found.")
    provider_status = payload.status.upper()
    if connection.provider == "google" and provider_status == "ACTIVE":
        provider_status = "ENABLED"
    try:
        configured_settings = provider_runtime_settings(connection.provider, db, settings)
        access_token = await _connection_access_token(connection, configured_settings)
        await update_campaign_status(
            connection, campaign.external_campaign_id, provider_status, access_token, configured_settings
        )
    except AdPlatformError as exc:
        connection.last_error = str(exc)[:1000]
        db.commit()
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    campaign.status = provider_status
    campaign.diagnostics = diagnose_campaign(provider_status, campaign.metrics)
    db.add(AuditLog(
        business_id=connection.business_id,
        actor="founder",
        action="ad_campaign.status_changed",
        entity_type="ad_campaign",
        entity_id=campaign.id,
        details={
            "provider": connection.provider,
            "external_campaign_id": campaign.external_campaign_id,
            "status": provider_status,
            "confirmed": True,
        },
    ))
    db.commit()
    return safe_campaign(campaign)
