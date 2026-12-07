"""Tests for public-web market-plan automation."""

from datetime import datetime, timezone
from decimal import Decimal
from types import SimpleNamespace

import httpx
import pytest
from sqlalchemy import select

from app.core.config import Settings, get_settings
from app.main import app
from app.models.entities import (
    AgentRun,
    Approval,
    AudienceSegment,
    Budget,
    Campaign,
    LocalServiceCredential,
    MarketingStrategy,
    MarketResearch,
)
from app.services.langsearch_search import LangSearchError, discover_market_sources
from app.services.market_plan import (
    CHANNEL_SHARE_NORMALIZATION_WARNING,
    FullMarketPlan,
    MarketPlanError,
    synthesize_full_market_plan,
)


def _create_business(client) -> dict:
    response = client.post(
        "/api/businesses",
        json={
            "name": "EcoRoast Labs",
            "description": "Sustainable specialty coffee delivery for remote teams.",
            "industry": "Food & Beverage",
            "location": "Paris, France",
            "target_market": "European remote tech companies",
            "customer_type": "B2B",
            "monthly_budget": 4000,
            "currency": "EUR",
            "business_objective": "Acquire recurring team coffee accounts.",
            "products": [],
        },
    )
    assert response.status_code == 201
    return response.json()


def _plan_data() -> dict:
    return {
        "solution_ideas": [
            {
                "title": "Pilot team subscriptions",
                "detail": "Test a small recurring delivery offer with remote teams.",
                "source_indexes": [0],
                "priority": "medium",
            }
        ],
        "improvements": [
            {
                "title": "Clarify the offer",
                "detail": "Explain delivery frequency and product benefits on the landing page.",
                "source_indexes": [0],
                "priority": "high",
            }
        ],
        "audience_segments": [
            {
                "segment_name": "Remote-first teams",
                "persona_name": "People operations lead",
                "summary": "A team buyer looking for practical employee benefits.",
                "pain_points": ["Limited office perks"],
                "buying_triggers": ["Team growth"],
                "preferred_channels": ["LinkedIn"],
                "assumptions": ["The company has a recurring team budget."],
            }
        ],
        "strategy": {
            "title": "Team coffee pilot",
            "positioning": "A convenient coffee program for distributed teams.",
            "recommended_channels": [
                {"channel": "LinkedIn", "purpose": "Reach team buyers.", "share": 60},
                {"channel": "Email", "purpose": "Follow up with qualified leads.", "share": 40},
            ],
            "key_messages": ["Roasted for distributed teams."],
            "assumptions": [],
            "risks": ["Demand has not yet been validated."],
        },
        "budget_recommendation": "Use the existing monthly budget for a measured pilot.",
        "campaign_drafts": [
            {
                "name": "Remote team coffee pilot",
                "channel": "LinkedIn",
                "headline": "Coffee for your distributed team",
                "body_copy": "Explore a recurring coffee delivery for your team.",
                "call_to_action": "Learn more",
                "creative_concept": "Show a remote team sharing a coffee break.",
            }
        ],
    }


@pytest.mark.anyio
async def test_langsearch_discovery_deduplicates_and_skips_private_urls(monkeypatch) -> None:
    business = SimpleNamespace(
        industry="Food & Beverage",
        location="Paris, France",
        target_market="European remote tech companies",
    )
    seen_queries: list[str] = []

    async def fake_post(_self, url, **kwargs):
        seen_queries.append(kwargs["json"]["query"])
        assert url == "https://api.langsearch.com/v1/web-search"
        assert kwargs["headers"]["Authorization"] == "Bearer test-key"
        assert kwargs["json"]["count"] == 5
        return httpx.Response(
            status_code=200,
            json={
                "data": {
                    "webPages": {
                        "value": [
                            {"name": "Market report", "url": "https://research.example/market"},
                            {"name": "Private service", "url": "http://127.0.0.1/internal"},
                            {"name": "Shared report", "url": "https://research.example/shared"},
                        ]
                    }
                }
            },
            request=httpx.Request("POST", url),
        )

    monkeypatch.setattr(httpx.AsyncClient, "post", fake_post)
    discovery = await discover_market_sources(
        business,
        Settings(langsearch_api_key="test-key"),
    )

    assert len(seen_queries) == 3
    assert len(discovery.queries) == 3
    assert discovery.urls_by_topic["market"] == [
        "https://research.example/market",
        "https://research.example/shared",
    ]
    assert discovery.urls_by_topic["competitor"] == []
    assert discovery.urls_by_topic["trend"] == []


@pytest.mark.anyio
async def test_langsearch_discovery_rejects_malformed_web_results(monkeypatch) -> None:
    business = SimpleNamespace(
        industry="Food & Beverage",
        location="Paris, France",
        target_market="European remote tech companies",
    )

    async def fake_post(_self, url, **_kwargs):
        return httpx.Response(
            status_code=200,
            json={"data": {"webPages": []}},
            request=httpx.Request("POST", url),
        )

    monkeypatch.setattr(httpx.AsyncClient, "post", fake_post)
    with pytest.raises(LangSearchError, match="invalid web results object"):
        await discover_market_sources(
            business,
            Settings(langsearch_api_key="test-key"),
        )


@pytest.mark.anyio
async def test_market_plan_rejects_invalid_citations_and_duplicate_channels() -> None:
    finding = MarketResearch(
        finding="Remote teams value recurring employee benefits.",
        supporting_excerpt="Remote teams value recurring employee benefits.",
        source_url="https://research.example/teams",
        source_title="Remote Team Report",
        topic="market",
        evidence_quality="medium",
        claim_type="observed",
    )

    class FakeOllama:
        def __init__(self, response: dict):
            self.response = response

        async def generate_json(self, **_kwargs):
            return self.response

    business_context = {
        "name": "EcoRoast",
        "industry": "Food & Beverage",
        "location": "Paris",
        "target_market": "Remote teams",
        "customer_type": "B2B",
        "business_objective": "Grow subscriptions",
        "monthly_budget": "4000",
        "currency": "EUR",
    }

    for source_index in (5, -1):
        invalid_citation = _plan_data()
        invalid_citation["solution_ideas"][0]["source_indexes"] = [source_index]
        with pytest.raises(MarketPlanError, match="invalid research source"):
            await synthesize_full_market_plan(
                ollama_client=FakeOllama(invalid_citation),
                business_context=business_context,
                findings=[finding],
            )

    duplicate_channels = _plan_data()
    duplicate_channels["strategy"]["recommended_channels"][1]["channel"] = "linkedin"
    with pytest.raises(MarketPlanError, match="duplicate strategy channels"):
        await synthesize_full_market_plan(
            ollama_client=FakeOllama(duplicate_channels),
            business_context=business_context,
            findings=[finding],
        )


@pytest.mark.anyio
async def test_market_plan_requests_structured_ollama_output() -> None:
    finding = MarketResearch(
        finding="Remote teams value recurring employee benefits.",
        supporting_excerpt="Remote teams value recurring employee benefits.",
        source_url="https://research.example/teams",
        source_title="Remote Team Report",
        topic="market",
        evidence_quality="medium",
        claim_type="observed",
    )

    class FakeOllama:
        async def generate_json(self, **kwargs):
            assert kwargs["response_schema"] == FullMarketPlan.model_json_schema()
            return _plan_data()

    business_context = {
        "name": "EcoRoast",
        "industry": "Food & Beverage",
        "location": "Paris",
        "target_market": "Remote teams",
        "customer_type": "B2B",
        "business_objective": "Grow subscriptions",
        "monthly_budget": "4000",
        "currency": "EUR",
    }

    plan = await synthesize_full_market_plan(
        ollama_client=FakeOllama(),
        business_context=business_context,
        findings=[finding],
    )

    assert plan.strategy.title == "Team coffee pilot"


@pytest.mark.anyio
async def test_market_plan_normalizes_channel_shares_to_one_hundred() -> None:
    finding = MarketResearch(
        finding="Remote teams value recurring employee benefits.",
        supporting_excerpt="Remote teams value recurring employee benefits.",
        source_url="https://research.example/teams",
        source_title="Remote Team Report",
        topic="market",
        evidence_quality="medium",
        claim_type="observed",
    )
    invalid_plan = _plan_data()
    invalid_plan["strategy"]["recommended_channels"][0]["share"] = 50

    class FakeOllama:
        async def generate_json(self, **_kwargs):
            return invalid_plan

    plan = await synthesize_full_market_plan(
        ollama_client=FakeOllama(),
        business_context={
            "name": "EcoRoast",
            "industry": "Food & Beverage",
            "location": "Paris",
            "target_market": "Remote teams",
            "customer_type": "B2B",
            "business_objective": "Grow subscriptions",
            "monthly_budget": "4000",
            "currency": "EUR",
        },
        findings=[finding],
    )

    assert plan.strategy.title == "Team coffee pilot"
    assert sum(channel.share for channel in plan.strategy.recommended_channels) == 100
    assert "Channel shares were proportionally normalized to total 100%." in plan.strategy.assumptions


def test_full_market_plan_requires_langsearch_key(client, db_session) -> None:
    business = _create_business(client)
    app.dependency_overrides[get_settings] = lambda: Settings(langsearch_api_key="")

    readiness = client.get("/api/automation/readiness")
    response = client.post(
        "/api/automation/full-market-plan",
        json={"business_id": business["id"]},
    )

    assert readiness.status_code == 200
    assert readiness.json() == {
        "langsearch_configured": False,
        "credential_source": None,
        "configuration_error": None,
    }
    assert response.status_code == 503
    assert "LANGSEARCH_API_KEY" in response.json()["detail"]
    assert list(db_session.scalars(select(AgentRun)).all()) == []


def test_langsearch_credential_is_encrypted_and_not_returned(client, db_session) -> None:
    api_key = "test-langsearch-replacement-key-123456"
    app.dependency_overrides[get_settings] = lambda: Settings(
        secret_key="integration-test-secret-for-langsearch-credential",
    )

    response = client.put(
        "/api/automation/langsearch-credentials",
        json={"api_key": api_key},
    )

    assert response.status_code == 200
    assert api_key not in response.text
    assert response.json() == {
        "langsearch_configured": True,
        "credential_source": "local",
    }
    credential = db_session.scalar(select(LocalServiceCredential))
    assert credential is not None
    assert credential.service == "langsearch"
    assert api_key not in credential.secret_encrypted
    readiness = client.get("/api/automation/readiness")
    assert readiness.json()["langsearch_configured"] is True
    assert readiness.json()["credential_source"] == "local"


def test_full_market_plan_persists_approval_gated_artifacts(
    client, db_session, monkeypatch
) -> None:
    business = _create_business(client)
    api_key = "test-langsearch-key-for-automated-plan"
    app.dependency_overrides[get_settings] = lambda: Settings(
        secret_key="integration-test-secret-for-langsearch-credential",
        ollama_main_model="test-model",
    )
    saved_key = client.put(
        "/api/automation/langsearch-credentials",
        json={"api_key": api_key},
    )
    assert saved_key.status_code == 200

    async def fake_discovery(_business_arg, settings):
        assert settings.langsearch_api_key == api_key
        return SimpleNamespace(
            urls_by_topic={
                "market": ["https://research.example/market"],
                "competitor": ["https://research.example/competitor"],
                "trend": ["https://research.example/trend"],
            },
            queries=["market", "competitor", "trend"],
        )

    async def fake_research(db, _settings, _payload):
        assert _payload.competitor_urls == ["https://research.example/competitor"]
        assert _payload.additional_urls == [
            "https://research.example/market",
            "https://research.example/trend",
        ]
        assert _payload.rss_urls == []
        assert _payload.founder_notes is None
        finding = MarketResearch(
            business_id=business["id"],
            topic="market",
            finding="Remote teams value recurring employee benefits.",
            source_title="Remote Team Report",
            source_url="https://research.example/market",
            published_at=None,
            retrieved_at=datetime.now(timezone.utc),
            supporting_excerpt="Remote teams value recurring employee benefits.",
            evidence_quality="medium",
            claim_type="observed",
        )
        db.add(finding)
        db.flush()
        return AgentRun(id="research-run-id"), [finding], []

    async def fake_synthesis(**_kwargs):
        plan = FullMarketPlan.model_validate(_plan_data())
        plan.strategy.assumptions.append(CHANNEL_SHARE_NORMALIZATION_WARNING)
        return plan

    monkeypatch.setattr(
        "app.api.routes.automation.discover_market_sources",
        fake_discovery,
    )
    monkeypatch.setattr(
        "app.api.routes.automation.execute_research_run",
        fake_research,
    )
    monkeypatch.setattr(
        "app.api.routes.automation.synthesize_full_market_plan",
        fake_synthesis,
    )

    response = client.post(
        "/api/automation/full-market-plan",
        json={"business_id": business["id"]},
    )

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["status"] == "completed"
    assert body["finding_count"] == 1
    assert body["generated"] == {
        "audience_segments": 1,
        "strategies": 1,
        "budgets": 1,
        "campaign_drafts": 1,
    }
    assert body["warnings"] == [CHANNEL_SHARE_NORMALIZATION_WARNING]
    assert body["evidence"][0]["source_url"] == "https://research.example/market"
    assert len(list(db_session.scalars(select(AudienceSegment)).all())) == 1
    assert len(list(db_session.scalars(select(MarketingStrategy)).all())) == 1
    budgets = list(db_session.scalars(select(Budget)).all())
    assert len(budgets) == 1
    assert budgets[0].total_budget == Decimal("4000.00")
    assert len(list(db_session.scalars(select(Campaign)).all())) == 1
    assert len(list(db_session.scalars(select(Approval)).all())) == 3

    latest = client.get(f"/api/automation/latest/{business['id']}")
    assert latest.status_code == 200
    assert latest.json()["plan"]["run_id"] == body["run_id"]
    assert latest.json()["plan"]["plan"]["strategy"]["title"] == "Team coffee pilot"
