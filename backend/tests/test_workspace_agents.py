import asyncio
from datetime import datetime, timedelta, timezone

from app.models.entities import Approval, Business, Campaign, CampaignMetric, MarketResearch
from app.services.market_plan import CampaignRecommendation, RecommendedChannel
from app.services.workspace_ai import (
    BudgetGeneration,
    CampaignGeneration,
    PerformanceAnalysis,
    PerformanceInsight,
    generate_campaign_drafts,
    generate_performance_analysis,
)


def _business(db_session):
    business = Business(
        name="Workspace Test Business",
        description="A business used to test AI workspace routes.",
        industry="Software",
        location="Remote",
        target_market="Small businesses",
        customer_type="B2B",
        monthly_budget=1000,
        business_objective="Grow qualified signups",
    )
    db_session.add(business)
    db_session.commit()
    return business


def test_campaign_generation_persists_ai_draft_with_research_sources(client, db_session, monkeypatch):
    business = _business(db_session)
    expected_business_id = business.id
    finding = MarketResearch(
        business_id=business.id,
        topic="market",
        finding="Small firms seek simpler onboarding.",
        source_title="Market note",
        source_url="https://example.com/market-note",
        supporting_excerpt="A cited excerpt.",
        evidence_quality="medium",
        claim_type="observed",
    )
    db_session.add(finding)
    db_session.commit()

    async def fake_generate(
        *,
        ollama_client,
        business,
        findings,
        quantity,
        preferred_channel,
        strategy_context,
        audience_context,
    ):
        assert ollama_client is not None
        assert business.id == expected_business_id
        assert findings == [finding]
        assert quantity == 1
        assert preferred_channel is None
        assert strategy_context is None
        assert audience_context == []
        return CampaignGeneration(campaign_drafts=[
            CampaignRecommendation(
                name="AI draft",
                channel="Email",
                headline="A grounded headline",
                body_copy="Campaign copy based on the saved market note.",
                call_to_action="Learn more",
                creative_concept="Explain the onboarding workflow.",
            )
        ])

    monkeypatch.setattr("app.api.routes.stubs.generate_campaign_drafts", fake_generate)
    response = client.post(
        "/api/campaigns/generate",
        json={"business_id": business.id, "quantity": 1},
    )

    assert response.status_code == 200
    campaign = response.json()["campaigns"][0]
    assert campaign["headline"] == "A grounded headline"
    saved_campaign = db_session.get(Campaign, campaign["id"])
    assert saved_campaign is not None
    approval = db_session.query(Approval).filter_by(entity_id=saved_campaign.id).one()
    assert approval.sources == [{"title": "Market note", "url": "https://example.com/market-note"}]


def test_budget_without_history_has_no_performance_projections(client, db_session, monkeypatch):
    business = _business(db_session)
    expected_business_id = business.id

    async def fake_generate(*, ollama_client, business, findings, monthly_budget, scenario, performance_context):
        assert ollama_client is not None
        assert business.id == expected_business_id
        assert findings == []
        assert monthly_budget == "1000"
        assert scenario == "base"
        assert performance_context["records"] == []
        return BudgetGeneration(
            recommendation="Use a measured test budget.",
            channel_allocations=[
                RecommendedChannel(channel="Search", purpose="Capture active demand", share=60),
                RecommendedChannel(channel="Email", purpose="Nurture leads", share=40),
            ],
        )

    monkeypatch.setattr("app.api.routes.stubs.generate_budget_plan", fake_generate)
    response = client.post("/api/budget/simulate", json={"business_id": business.id})

    assert response.status_code == 200
    result = response.json()
    assert result["estimated_clicks"] is None
    assert result["estimated_conversions"] is None
    assert result["estimated_cac"] is None
    assert result["estimated_roas"] is None


def test_malformed_csv_is_rejected_without_partial_import(client, db_session):
    business = _business(db_session)
    csv_content = (
        "campaign_name,channel,spend,impressions,clicks,conversions,revenue\n"
        "Valid row,Search,10,100,10,2,20\n"
        "Invalid row,Search,not-a-number,100,10,2,20\n"
    )

    response = client.post(
        f"/api/performance/import?business_id={business.id}",
        files={"file": ("metrics.csv", csv_content, "text/csv")},
    )

    assert response.status_code == 422
    assert "row 3" in response.json()["detail"]
    assert db_session.query(CampaignMetric).count() == 0


def test_performance_analysis_uses_imported_measured_metrics(client, db_session, monkeypatch):
    business = _business(db_session)
    csv_content = (
        "campaign_name,channel,spend,impressions,clicks,conversions,revenue\n"
        "Search test,Search,100,2000,80,8,300\n"
    )
    imported = client.post(
        f"/api/performance/import?business_id={business.id}",
        files={"file": ("metrics.csv", csv_content, "text/csv")},
    )
    assert imported.status_code == 200

    captured = {}

    async def fake_analyze(**kwargs):
        captured["metrics"] = kwargs["metrics"]
        return PerformanceAnalysis(
            summary="The imported campaign has measurable activity.",
            insights=[
                PerformanceInsight(
                    severity="medium",
                    signal="Review conversion efficiency",
                    evidence="The campaign recorded 8 conversions from 80 clicks.",
                    recommendation="Review the landing page before changing spend.",
                )
            ],
        )

    monkeypatch.setattr("app.api.routes.stubs.generate_performance_analysis", fake_analyze)
    response = client.post("/api/performance/analyze", json={"business_id": business.id})

    assert response.status_code == 200
    assert response.json()["record_count"] == 1
    assert response.json()["sources"] == ["csv_import"]
    assert captured["metrics"][0]["conversions"] == 8
    assert response.json()["insights"][0]["signal"] == "Review conversion efficiency"
    latest = client.get(f"/api/performance/latest?business_id={business.id}")
    assert latest.status_code == 200
    assert latest.json()["run_id"] == response.json()["run_id"]
    summary = client.get(f"/api/performance/summary?business_id={business.id}").json()
    assert summary["campaigns"][0]["campaign_name"] == "Search test"
    assert summary["campaigns"][0]["roas"] == 3

    metric = db_session.query(CampaignMetric).one()
    metric.imported_at = datetime.now(timezone.utc) + timedelta(minutes=5)
    db_session.commit()
    stale_analysis = client.get(f"/api/performance/latest?business_id={business.id}")
    assert stale_analysis.status_code == 200
    assert stale_analysis.json() is None


def test_performance_analysis_requires_measured_data(client, db_session):
    business = _business(db_session)

    response = client.post("/api/performance/analyze", json={"business_id": business.id})

    assert response.status_code == 422
    assert "Import campaign metrics" in response.json()["detail"]


def test_campaign_generation_trims_extra_local_model_drafts(db_session):
    business = _business(db_session)

    class FakeOllama:
        async def generate_json(self, **kwargs):
            assert kwargs["response_schema"] is not None
            draft = {
                "name": "AI draft",
                "channel": "Email",
                "headline": "A supported headline",
                "body_copy": "A restrained product-focused message.",
                "call_to_action": "Learn more",
                "creative_concept": "Describe the product clearly.",
            }
            return {"campaign_drafts": [draft, {**draft, "name": "Extra draft"}]}

    generated = asyncio.run(
        generate_campaign_drafts(
            ollama_client=FakeOllama(),
            business=business,
            findings=[],
            quantity=1,
            preferred_channel=None,
            strategy_context=None,
            audience_context=[],
        )
    )

    assert len(generated.campaign_drafts) == 1
    assert generated.campaign_drafts[0].name == "AI draft"


def test_performance_analysis_replaces_model_metrics_with_measured_totals(db_session):
    business = _business(db_session)

    class FakeOllama:
        async def generate_json(self, **kwargs):
            assert kwargs["response_schema"] is not None
            return {
                "summary": "Unverified model summary.",
                "insights": [{
                    "severity": "medium",
                    "signal": "Review conversion efficiency",
                    "evidence": "The data shows CTR of 99%.",
                    "recommendation": "Review the landing page before changing spend.",
                }],
            }

    analysis = asyncio.run(
        generate_performance_analysis(
            ollama_client=FakeOllama(),
            business=business,
            metrics=[
                {
                    "campaign_name": "Measured USD campaign",
                    "currency": "USD",
                    "spend": 100.0,
                    "revenue": 300.0,
                    "impressions": 2000,
                    "clicks": 80,
                    "conversions": 8,
                },
                {
                    "campaign_name": "Measured EUR campaign",
                    "currency": "EUR",
                    "spend": 50.0,
                    "revenue": 100.0,
                    "impressions": 1000,
                    "clicks": 50,
                    "conversions": 5,
                },
            ],
        )
    )

    assert "USD: 1 records, spend=100.00" in analysis.summary
    assert "CTR=4.00%" in analysis.summary
    assert "CPC=1.25" in analysis.summary
    assert "cost per conversion=12.50" in analysis.summary
    assert "ROAS=3.00" in analysis.summary
    assert "EUR: 1 records, spend=50.00" in analysis.summary
    assert "spend=150.00" not in analysis.summary
    assert analysis.insights[0].evidence == analysis.summary
