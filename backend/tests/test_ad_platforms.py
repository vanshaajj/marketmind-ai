"""Tests for ad account OAuth flows, safe tokens, sync, and diagnostics."""

import asyncio
from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qs, urlparse

from app.core.config import Settings
from app.core.config import get_settings
from app.main import app
from app.models.entities import (
    AdCampaignSnapshot,
    AdPlatformAppConfig,
    AdPlatformConnection,
    Business,
    OAuthFlow,
)
from app.services.ad_platforms import (
    _normalize_meta_campaign,
    decrypt_token,
    diagnose_campaign,
    encryption_key_ready,
    encrypt_token,
    initialize_local_encryption_key,
    refresh_provider_token,
)


def test_provider_tokens_are_encrypted_and_round_trip() -> None:
    settings = Settings(secret_key="a test-only long enough secret value")
    encrypted = encrypt_token("provider-access-token", settings)
    assert encrypted != "provider-access-token"
    assert "provider-access-token" not in encrypted
    assert decrypt_token(encrypted, settings) == "provider-access-token"


def test_local_encryption_key_is_initialized_once(tmp_path) -> None:
    key_path = tmp_path / "marketmind" / "token.key"
    settings = Settings(
        secret_key="dev-only-change-before-production",
        ad_token_encryption_key_file=str(key_path),
        app_env="development",
    )

    assert not encryption_key_ready(settings)
    assert initialize_local_encryption_key(settings)
    first_key = key_path.read_text(encoding="utf-8")
    assert len(first_key) >= 32
    assert initialize_local_encryption_key(settings)
    assert key_path.read_text(encoding="utf-8") == first_key


def test_linkedin_refresh_token_is_rotated_and_kept_encrypted(monkeypatch) -> None:
    settings = Settings(
        secret_key="random-test-secret-value-with-more-than-thirty-two-characters",
        linkedin_client_id="linkedin-client-id",
        linkedin_client_secret="linkedin-client-secret",
    )
    connection = AdPlatformConnection(
        business_id="business-id",
        provider="linkedin",
        external_account_id="account-id",
        account_name="Test account",
        access_token_encrypted=encrypt_token("old-access-token", settings),
        refresh_token_encrypted=encrypt_token("old-refresh-token", settings),
    )
    request = {}

    async def fake_request(method, url, *, provider, settings, **kwargs):
        request.update(method=method, url=url, provider=provider, **kwargs)
        return {
            "access_token": "new-access-token",
            "refresh_token": "new-refresh-token",
            "expires_in": 86400,
        }

    monkeypatch.setattr("app.services.ad_platforms._request", fake_request)
    access_token = asyncio.run(refresh_provider_token(connection, settings))

    assert access_token == "new-access-token"
    assert request["method"] == "POST"
    assert request["url"] == "https://www.linkedin.com/oauth/v2/accessToken"
    assert request["data"]["grant_type"] == "refresh_token"
    assert request["data"]["refresh_token"] == "old-refresh-token"
    assert decrypt_token(connection.access_token_encrypted, settings) == "new-access-token"
    assert decrypt_token(connection.refresh_token_encrypted, settings) == "new-refresh-token"


def test_meta_campaign_metrics_are_normalized_and_diagnostic() -> None:
    campaign = _normalize_meta_campaign({
        "id": "campaign-1",
        "name": "Test",
        "status": "ACTIVE",
        "objective": "OUTCOME_SALES",
        "daily_budget": "5000",
        "insights": {
            "data": [{
                "impressions": "1000",
                "clicks": "5",
                "spend": "50",
                "actions": [{"action_type": "purchase", "value": "0"}],
                "action_values": [],
            }]
        },
    })
    assert campaign["metrics"]["ctr"] == 0.005
    issues = diagnose_campaign(campaign["status"], campaign["metrics"])
    assert any("Click-through rate" in item["signal"] for item in issues)


def test_empty_campaign_metrics_do_not_claim_success() -> None:
    issues = diagnose_campaign("ACTIVE", {
        "impressions": 0,
        "clicks": 0,
        "spend": 0,
        "conversions": 0,
        "ctr": None,
    })
    assert issues[0]["severity"] == "high"
    assert "No impressions" in issues[0]["signal"]


def test_oauth_callback_rejects_unknown_state(client) -> None:
    response = client.get("/api/integrations/meta/callback?state=not-a-valid-state&code=unused")
    assert response.status_code == 400


def test_live_campaign_change_requires_confirmation(client) -> None:
    response = client.post(
        "/api/integrations/campaigns/not-a-campaign/status",
        json={"status": "paused", "confirmed": False},
    )
    assert response.status_code == 400
    assert "confirmation" in response.json()["detail"].lower()


def test_connection_listing_never_returns_credentials(client, db_session) -> None:
    business_response = client.post(
        "/api/businesses",
        json={
            "name": "Token Test Business",
            "description": "A test business used to verify account token privacy.",
            "industry": "Software",
            "location": "Remote",
            "target_market": "Small teams",
            "monthly_budget": 1000,
            "business_objective": "Grow qualified signups",
            "products": [],
        },
    )
    assert business_response.status_code == 201
    business_id = business_response.json()["id"]
    db_session.add(AdPlatformConnection(
        business_id=business_id,
        provider="meta",
        external_account_id="act-123",
        account_name="Safe Account",
        access_token_encrypted="encrypted-value",
        scopes=["ads_read"],
    ))
    db_session.commit()

    response = client.get(f"/api/integrations?business_id={business_id}")
    assert response.status_code == 200
    encoded = response.text
    assert "encrypted-value" not in encoded
    assert "access_token" not in encoded
    assert response.json()[0]["account_name"] == "Safe Account"


def test_oauth_sync_diagnose_and_confirm_pause(client, db_session, monkeypatch) -> None:
    business = Business(
        name="Ad Integration Test",
        description="A test business profile for linked campaign account integration.",
        industry="Software",
        location="Remote",
        target_market="Small businesses",
        customer_type="B2B",
        monthly_budget=1000,
        currency="USD",
        business_objective="Grow qualified signups",
    )
    db_session.add(business)
    db_session.flush()
    flow = OAuthFlow(
        id="one-time-test-state",
        provider="meta",
        business_id=business.id,
        expires_at=datetime.now(timezone.utc) + timedelta(minutes=5),
    )
    db_session.add(flow)
    db_session.commit()
    settings = Settings(
        secret_key="random-test-secret-value-with-more-than-thirty-two-characters",
        meta_app_id="test-app-id",
        meta_app_secret="test-app-secret",
    )
    app.dependency_overrides[get_settings] = lambda: settings
    monkeypatch.setattr(
        "app.api.routes.integrations.exchange_code",
        lambda provider, code, settings: _async_result({
            "access_token": "plain-provider-token",
            "expires_in": 3600,
            "scope": "ads_read ads_management",
        }),
    )
    monkeypatch.setattr(
        "app.api.routes.integrations.list_provider_accounts",
        lambda provider, token, settings: _async_result([
            {"id": "act_55", "name": "Demo Account", "currency": "USD"},
        ]),
    )

    callback = client.get(
        "/api/integrations/meta/callback?state=one-time-test-state&code=test-code",
        follow_redirects=False,
    )
    assert callback.status_code == 307
    redirect = parse_qs(urlparse(callback.headers["location"]).query)
    assert redirect["connected"] == ["meta"]
    connection = db_session.query(AdPlatformConnection).one()
    assert connection.access_token_encrypted != "plain-provider-token"

    campaigns = [{
        "id": "campaign-55",
        "name": "Low CTR campaign",
        "status": "ACTIVE",
        "objective": "OUTCOME_SALES",
        "budget_amount": 50,
        "metrics": {
            "impressions": 1000,
            "clicks": 5,
            "spend": 20,
            "conversions": 0,
            "revenue": 0,
            "ctr": 0.005,
            "cpc": 4,
            "cpa": None,
            "roas": None,
        },
    }]
    monkeypatch.setattr(
        "app.api.routes.integrations.sync_campaigns",
        lambda connection, token, settings: _async_result(campaigns),
    )
    sync_response = client.post(f"/api/integrations/{connection.id}/sync")
    assert sync_response.status_code == 200
    snapshot = db_session.query(AdCampaignSnapshot).one()
    assert any("Click-through rate" in item["signal"] for item in snapshot.diagnostics)

    called = []

    async def record_status(connection, campaign_id, new_status, token, settings):
        called.append((campaign_id, new_status, token))

    monkeypatch.setattr("app.api.routes.integrations.update_campaign_status", record_status)
    missing_confirmation = client.post(
        f"/api/integrations/campaigns/{snapshot.id}/status",
        json={"status": "paused", "confirmed": False},
    )
    assert missing_confirmation.status_code == 400
    assert called == []

    pause_response = client.post(
        f"/api/integrations/campaigns/{snapshot.id}/status",
        json={"status": "paused", "confirmed": True},
    )
    assert pause_response.status_code == 200
    assert called == [("campaign-55", "PAUSED", "plain-provider-token")]
    assert pause_response.json()["status"] == "PAUSED"

    replay = client.get(
        "/api/integrations/meta/callback?state=one-time-test-state&code=replay",
        follow_redirects=False,
    )
    assert replay.status_code == 400


async def _async_result(value):
    return value


def test_provider_settings_can_be_configured_without_exposing_secrets(client, db_session, tmp_path):
    settings = Settings(
        secret_key="dev-only-change-before-production",
        ad_token_encryption_key_file=str(tmp_path / "ad-token.key"),
    )
    assert initialize_local_encryption_key(settings)
    app.dependency_overrides[get_settings] = lambda: settings
    response = client.put(
        "/api/integrations/meta/settings",
        json={"client_id": "meta-app-id", "client_secret": "meta-app-secret"},
    )
    assert response.status_code == 200
    assert response.json()["configured"] is True
    assert "meta-app-secret" not in response.text

    stored = db_session.query(AdPlatformAppConfig).one()
    assert stored.client_secret_encrypted != "meta-app-secret"
    assert "meta-app-secret" not in stored.client_secret_encrypted
    assert decrypt_token(stored.client_secret_encrypted, settings) == "meta-app-secret"


def test_linkedin_settings_require_trusted_https_callback(client):
    settings = Settings(secret_key="random-test-secret-value-with-more-than-thirty-two-characters")
    app.dependency_overrides[get_settings] = lambda: settings
    response = client.put(
        "/api/integrations/linkedin/settings",
        json={
            "client_id": "linkedin-app-id",
            "client_secret": "linkedin-app-secret",
            "redirect_uri": "http://localhost:8000/api/integrations/linkedin/callback",
        },
    )
    assert response.status_code == 422
    assert "HTTPS" in response.json()["detail"]
