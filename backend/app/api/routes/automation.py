"""On-demand online market research and AI marketing-plan automation."""

from datetime import datetime, timezone
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, SecretStr
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.db.session import get_db
from app.models.entities import (
    AgentRun,
    Approval,
    AudienceSegment,
    Budget,
    Business,
    Campaign,
    AuditLog,
    LocalServiceCredential,
    MarketingStrategy,
    MarketResearch,
)
from app.schemas.research import FullMarketPlanRunRequest, ResearchRunRequest
from app.security.url_safety import UnsafeURLError
from app.services.ad_platforms import AdPlatformError, decrypt_token, encrypt_token, encryption_key_ready
from app.services.langsearch_search import LangSearchError, discover_market_sources
from app.services.market_plan import (
    CHANNEL_SHARE_NORMALIZATION_WARNING,
    MarketPlanError,
    synthesize_full_market_plan,
)
from app.services.ollama_client import OllamaClient, OllamaUnavailableError
from app.services.research_service import execute_research_run
from app.workflows.research_workflow import NoResearchSourcesError

router = APIRouter(prefix="/api/automation", tags=["market-plan-automation"])


class LangSearchCredentialRequest(BaseModel):
    api_key: SecretStr


def _langsearch_runtime_settings(
    db: Session,
    settings: Settings,
) -> tuple[Settings, str | None]:
    credential = db.scalar(
        select(LocalServiceCredential).where(LocalServiceCredential.service == "langsearch")
    )
    if credential is not None:
        api_key = decrypt_token(credential.secret_encrypted, settings)
        return settings.model_copy(update={"langsearch_api_key": api_key}), "local"
    if settings.langsearch_api_key.strip():
        return settings, "environment"
    return settings, None


def _business_or_404(db: Session, business_id: str) -> Business:
    business = db.get(Business, business_id)
    if business is None:
        raise HTTPException(status_code=404, detail="Business profile not found.")
    return business


def _unique(values: list[str]) -> list[str]:
    return list(dict.fromkeys(value.strip() for value in values if value.strip()))


def _evidence_payload(findings: list[MarketResearch]) -> list[dict[str, object]]:
    return [
        {
            "source_index": index,
            "topic": finding.topic,
            "finding": finding.finding,
            "source_title": finding.source_title,
            "source_url": finding.source_url,
            "published_at": finding.published_at.isoformat() if finding.published_at else None,
            "evidence_quality": finding.evidence_quality,
            "claim_type": finding.claim_type,
        }
        for index, finding in enumerate(findings)
    ]


def _channel_allocations(total: Decimal, channels: list[dict[str, object]]) -> dict[str, float]:
    allocations: dict[str, float] = {}
    remaining = total
    for index, channel in enumerate(channels):
        if index == len(channels) - 1:
            amount = remaining
        else:
            amount = (total * Decimal(int(channel["share"])) / Decimal(100)).quantize(Decimal("0.01"))
            remaining -= amount
        allocations[str(channel["channel"])] = float(amount)
    return allocations


@router.get("/readiness")
def automation_readiness(
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    try:
        runtime_settings, credential_source = _langsearch_runtime_settings(db, settings)
    except AdPlatformError as exc:
        return {
            "langsearch_configured": False,
            "credential_source": None,
            "configuration_error": str(exc),
        }
    return {
        "langsearch_configured": bool(runtime_settings.langsearch_api_key.strip()),
        "credential_source": credential_source,
        "configuration_error": None,
    }


@router.put("/langsearch-credentials")
def save_langsearch_credential(
    payload: LangSearchCredentialRequest,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    if not encryption_key_ready(settings):
        raise HTTPException(
            status_code=503,
            detail="Local credential encryption is unavailable. Restart the backend and check its app-data folder permissions.",
        )
    api_key = payload.api_key.get_secret_value().strip()
    if not api_key:
        raise HTTPException(status_code=422, detail="A LangSearch API key is required.")

    credential = db.scalar(
        select(LocalServiceCredential).where(LocalServiceCredential.service == "langsearch")
    )
    if credential is None:
        credential = LocalServiceCredential(
            service="langsearch",
            secret_encrypted=encrypt_token(api_key, settings),
        )
        db.add(credential)
    else:
        credential.secret_encrypted = encrypt_token(api_key, settings)
    db.flush()
    db.add(AuditLog(
        actor="founder",
        action="automation.langsearch_configured",
        entity_type="local_service_credential",
        entity_id=credential.id,
        details={"service": "langsearch"},
    ))
    db.commit()
    return {"langsearch_configured": True, "credential_source": "local"}


@router.get("/latest/{business_id}")
def latest_market_plan(business_id: str, db: Session = Depends(get_db)):
    _business_or_404(db, business_id)
    run = db.scalar(
        select(AgentRun)
        .where(
            AgentRun.business_id == business_id,
            AgentRun.agent_name == "full_market_plan_agent",
            AgentRun.status == "completed",
        )
        .order_by(AgentRun.started_at.desc())
        .limit(1)
    )
    if run is None:
        return {"plan": None}
    return {
        "plan": {
            "run_id": run.id,
            "status": run.status,
            "started_at": run.started_at,
            **(run.output_payload or {}),
        },
    }


@router.post("/full-market-plan")
async def run_full_market_plan(
    payload: FullMarketPlanRunRequest,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    business = _business_or_404(db, payload.business_id)
    try:
        settings = _langsearch_runtime_settings(db, settings)[0]
    except AdPlatformError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    if not settings.langsearch_api_key.strip():
        raise HTTPException(
            status_code=503,
            detail="Automatic web research needs a LangSearch API key. Save it on the Research page or set LANGSEARCH_API_KEY in the backend environment.",
        )

    plan_run = AgentRun(
        business_id=business.id,
        agent_name="full_market_plan_agent",
        model_name=settings.ollama_main_model,
        status="running",
        input_payload={"focus_topics": ["market", "competitor", "trend"]},
    )
    db.add(plan_run)
    db.commit()
    db.refresh(plan_run)

    try:
        discovery = await discover_market_sources(business, settings)
        competitor_urls = discovery.urls_by_topic["competitor"][:10]
        additional_urls = _unique(
            discovery.urls_by_topic["market"]
            + discovery.urls_by_topic["trend"]
        )[:10]
        research_payload = ResearchRunRequest(
            business_id=business.id,
            competitor_urls=competitor_urls,
            rss_urls=[],
            additional_urls=additional_urls,
            founder_notes=None,
            focus_topics=["market", "competitor", "trend"],
        )
        source_count = len(_unique(
            ([business.website_url] if business.website_url else [])
            + competitor_urls
            + additional_urls
        ))
        research_run, findings, warnings = await execute_research_run(
            db,
            settings,
            research_payload,
        )
        plan = await synthesize_full_market_plan(
            ollama_client=OllamaClient(settings),
            business_context={
                "name": business.name,
                "industry": business.industry,
                "location": business.location,
                "target_market": business.target_market,
                "customer_type": business.customer_type,
                "business_objective": business.business_objective,
                "monthly_budget": str(business.monthly_budget),
                "currency": business.currency,
            },
            findings=findings,
        )
        if CHANNEL_SHARE_NORMALIZATION_WARNING in plan.strategy.assumptions:
            warnings.append(CHANNEL_SHARE_NORMALIZATION_WARNING)
    except (LangSearchError, NoResearchSourcesError, OllamaUnavailableError, MarketPlanError, UnsafeURLError) as exc:
        plan_run.status = "failed"
        plan_run.error_message = str(exc)[:1000]
        plan_run.finished_at = datetime.now(timezone.utc)
        db.commit()
        if isinstance(exc, NoResearchSourcesError):
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        if isinstance(exc, UnsafeURLError):
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    evidence = _evidence_payload(findings)
    plan_data = plan.model_dump(mode="json")
    total_budget = Decimal(business.monthly_budget)
    channels = [channel.model_dump() for channel in plan.strategy.recommended_channels]
    allocation = _channel_allocations(total_budget, channels)
    source_references = [
        {"title": item["source_title"], "url": item["source_url"]}
        for item in evidence
    ]

    audience_rows = [
        AudienceSegment(
            business_id=business.id,
            agent_run_id=plan_run.id,
            segment_name=audience.segment_name,
            persona_name=audience.persona_name,
            summary=audience.summary,
            pain_points=audience.pain_points,
            buying_triggers=audience.buying_triggers,
            preferred_channels=audience.preferred_channels,
            assumptions=audience.assumptions,
        )
        for audience in plan.audience_segments
    ]
    strategy = MarketingStrategy(
        business_id=business.id,
        agent_run_id=plan_run.id,
        title=plan.strategy.title,
        positioning=plan.strategy.positioning,
        recommended_channels=channels,
        key_messages=plan.strategy.key_messages,
        assumptions=plan.strategy.assumptions,
        risks=plan.strategy.risks,
    )
    db.add(strategy)
    db.flush()
    budget = Budget(
        business_id=business.id,
        strategy_id=strategy.id,
        scenario="base",
        total_budget=total_budget,
        channel_allocations=allocation,
        is_estimate=True,
        assumptions={
            "recommendation": plan.budget_recommendation,
            "channel_shares": {str(item["channel"]): item["share"] for item in channels},
            "forecast_note": "No verified channel performance benchmarks were available; this plan does not forecast clicks or conversions.",
        },
    )
    campaign_rows = [
        Campaign(
            business_id=business.id,
            agent_run_id=plan_run.id,
            name=campaign.name,
            channel=campaign.channel,
            asset_type="marketing_campaign",
            headline=campaign.headline,
            body_copy=campaign.body_copy,
            call_to_action=campaign.call_to_action,
            creative_concept=campaign.creative_concept,
        )
        for campaign in plan.campaign_drafts
    ]
    db.add_all([*audience_rows, budget, *campaign_rows])
    db.flush()

    db.add(Approval(
        business_id=business.id,
        entity_type="strategy",
        entity_id=strategy.id,
        title=strategy.title,
        recommendation="Review and approve this evidence-informed market strategy.",
        reasoning=strategy.positioning,
        sources=source_references,
        assumptions=strategy.assumptions,
        risks=strategy.risks,
    ))
    db.add(Approval(
        business_id=business.id,
        entity_type="budget",
        entity_id=budget.id,
        title="Evidence-informed monthly budget",
        recommendation=plan.budget_recommendation,
        reasoning="Channel allocations follow the generated strategy; no unverified performance forecast is included.",
        sources=source_references,
        assumptions=[budget.assumptions["forecast_note"]],
        risks=["Actual costs and conversion rates require campaign data."],
    ))
    for campaign in campaign_rows:
        db.add(Approval(
            business_id=business.id,
            entity_type="campaign",
            entity_id=campaign.id,
            title=campaign.name,
            recommendation="Review this AI-generated campaign draft before use.",
            reasoning=campaign.creative_concept or "",
            sources=source_references,
            assumptions=["AI-generated copy requires factual and brand review."],
            risks=["No external campaign is published automatically."],
        ))

    generated = {
        "audience_segments": len(audience_rows),
        "strategies": 1,
        "budgets": 1,
        "campaign_drafts": len(campaign_rows),
    }
    plan_run.status = "completed"
    plan_run.finished_at = datetime.now(timezone.utc)
    plan_run.output_payload = {
        "plan": plan_data,
        "evidence": evidence,
        "search_queries": discovery.queries,
        "source_count": source_count,
        "finding_count": len(findings),
        "generated": generated,
        "warnings": warnings,
        "research_run_id": research_run.id,
    }
    db.add(AuditLog(
        business_id=business.id,
        actor="market_plan_agent",
        action="market_plan.completed",
        entity_type="agent_run",
        entity_id=plan_run.id,
        details={"finding_count": len(findings), "generated": generated},
    ))
    db.commit()

    return {
        "run_id": plan_run.id,
        "status": plan_run.status,
        **plan_run.output_payload,
    }
