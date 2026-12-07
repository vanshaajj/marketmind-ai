"""Functional audience, strategy, budget, campaign, approval, and analytics APIs."""

import csv
import io
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from typing import Any, Literal, NoReturn

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.db.session import get_db
from app.models.entities import (
    AdCampaignSnapshot,
    AdPlatformConnection,
    AgentRun,
    Approval,
    AudienceSegment,
    Budget,
    Business,
    Campaign,
    CampaignMetric,
    MarketingStrategy,
    MarketResearch,
)
from app.services.ollama_client import OllamaClient, OllamaUnavailableError
from app.services.workspace_ai import (
    WorkspaceAIError,
    generate_audience_segments,
    generate_budget_plan,
    generate_campaign_drafts,
    generate_marketing_strategy,
    generate_performance_analysis,
)

router = APIRouter(prefix="/api", tags=["marketing-workspace"])


class BusinessRequest(BaseModel):
    business_id: str


class AudienceRequest(BusinessRequest):
    segment_count: int = Field(default=2, ge=1, le=5)


class StrategyRequest(BusinessRequest):
    goal: str | None = None


class BudgetRequest(BusinessRequest):
    scenario: Literal["conservative", "base", "optimistic"] = "base"
    monthly_budget: float | None = Field(default=None, gt=0)


class CampaignRequest(BusinessRequest):
    channel: str | None = None
    asset_type: str = "social_post"
    quantity: int = Field(default=3, ge=1, le=10)


class ApprovalRequest(BaseModel):
    decision: Literal["approved", "rejected"]
    reviewer_note: str | None = None


def _business(db: Session, business_id: str) -> Business:
    business = db.get(Business, business_id)
    if business is None:
        raise HTTPException(status_code=404, detail="Business profile not found.")
    return business


def _run(db: Session, business: Business, agent_name: str, settings: Settings) -> AgentRun:
    run = AgentRun(
        business_id=business.id,
        agent_name=agent_name,
        model_name=settings.ollama_main_model,
        status="running",
        output_payload={},
    )
    db.add(run)
    db.commit()
    db.refresh(run)
    return run


def _finish_run(db: Session, run: AgentRun, output: dict[str, Any]) -> None:
    run.status = "completed"
    run.finished_at = datetime.now(timezone.utc)
    run.output_payload = output
    db.commit()


def _fail_run(db: Session, run: AgentRun, error: Exception) -> NoReturn:
    run.status = "failed"
    run.error_message = str(error)[:1000]
    run.finished_at = datetime.now(timezone.utc)
    db.commit()
    status_code = status.HTTP_503_SERVICE_UNAVAILABLE if isinstance(error, OllamaUnavailableError) else status.HTTP_502_BAD_GATEWAY
    raise HTTPException(status_code=status_code, detail=str(error)) from error


def _latest_findings(db: Session, business_id: str) -> list[MarketResearch]:
    return list(db.scalars(
        select(MarketResearch)
        .where(MarketResearch.business_id == business_id)
        .order_by(MarketResearch.created_at.desc())
        .limit(20)
    ).all())


def _approval_sources(findings: list[MarketResearch]) -> list[dict[str, str]]:
    return [{"title": item.source_title, "url": item.source_url} for item in findings]


def _performance_records(
    db: Session,
    business_id: str,
    business_currency: str,
) -> list[dict[str, Any]]:
    records: list[dict[str, Any]] = []
    imported = db.scalars(
        select(CampaignMetric)
        .where(
            CampaignMetric.business_id == business_id,
            CampaignMetric.is_simulated.is_(False),
        )
        .order_by(CampaignMetric.imported_at.desc())
        .limit(500)
    ).all()
    records.extend(
        {
            "source": "csv_import",
            "currency": business_currency,
            "measured_at": row.imported_at.isoformat(),
            "campaign_name": row.campaign_name,
            "channel": row.channel,
            "spend": float(row.spend),
            "impressions": row.impressions,
            "clicks": row.clicks,
            "conversions": row.conversions,
            "revenue": float(row.revenue),
            "ctr": row.ctr,
            "cpc": float(row.cpc),
            "cac": float(row.cac) if row.cac is not None else None,
            "roas": row.roas,
        }
        for row in imported
    )
    snapshots = db.execute(
        select(AdCampaignSnapshot, AdPlatformConnection)
        .join(AdPlatformConnection, AdPlatformConnection.id == AdCampaignSnapshot.connection_id)
        .where(AdPlatformConnection.business_id == business_id)
        .order_by(AdCampaignSnapshot.synced_at.desc())
        .limit(500)
    ).all()
    records.extend(
        {
            "source": connection.provider,
            "currency": snapshot.currency or connection.currency or business_currency,
            "measured_at": snapshot.synced_at.isoformat(),
            "campaign_name": snapshot.name,
            "channel": connection.provider,
            "status": snapshot.status,
            "impressions": snapshot.metrics.get("impressions", 0),
            "clicks": snapshot.metrics.get("clicks", 0),
            "spend": snapshot.metrics.get("spend", 0),
            "conversions": snapshot.metrics.get("conversions", 0),
            "revenue": snapshot.metrics.get("revenue", 0),
            "ctr": snapshot.metrics.get("ctr"),
            "cpc": snapshot.metrics.get("cpc"),
            "cac": snapshot.metrics.get("cpa"),
            "roas": snapshot.metrics.get("roas"),
        }
        for snapshot, connection in snapshots
    )
    return records


def _performance_totals(
    records: list[dict[str, Any]],
    currency: str | None = None,
) -> dict[str, float | int]:
    selected_records = [
        row for row in records
        if currency is None or row.get("currency") == currency
    ]
    return {
        "spend": sum(float(row.get("spend") or 0) for row in selected_records),
        "revenue": sum(float(row.get("revenue") or 0) for row in selected_records),
        "impressions": sum(int(row.get("impressions") or 0) for row in selected_records),
        "clicks": sum(int(row.get("clicks") or 0) for row in selected_records),
        "conversions": sum(int(row.get("conversions") or 0) for row in selected_records),
    }


def _latest_measurement(records: list[dict[str, Any]]) -> datetime | None:
    timestamps = []
    for record in records:
        measured_at = datetime.fromisoformat(record["measured_at"])
        if measured_at.tzinfo is None:
            measured_at = measured_at.replace(tzinfo=timezone.utc)
        timestamps.append(measured_at)
    return max(timestamps) if timestamps else None


def _allocate_budget(total: Decimal, channels: list[dict[str, Any]]) -> dict[str, float]:
    total_cents = int((total * 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP))
    apportioned = [divmod(total_cents * int(channel["share"]), 100) for channel in channels]
    cents = [amount for amount, _ in apportioned]
    remainder = total_cents - sum(cents)
    order = sorted(range(len(channels)), key=lambda index: (-apportioned[index][1], index))
    for index in order[:remainder]:
        cents[index] += 1
    return {
        str(channel["channel"]): float(Decimal(cents[index]) / 100)
        for index, channel in enumerate(channels)
    }


@router.post("/audience/generate")
async def generate_audience(payload: AudienceRequest, db: Session = Depends(get_db), settings: Settings = Depends(get_settings)):
    business = _business(db, payload.business_id)
    run = _run(db, business, "audience_agent", settings)
    findings = _latest_findings(db, business.id)
    try:
        generated = await generate_audience_segments(
            ollama_client=OllamaClient(settings),
            business=business,
            findings=findings,
            segment_count=payload.segment_count,
        )
    except (OllamaUnavailableError, WorkspaceAIError) as exc:
        _fail_run(db, run, exc)

    segments = [
        AudienceSegment(
            business_id=business.id,
            agent_run_id=run.id,
            **segment.model_dump(),
        )
        for segment in generated.segments
    ]
    db.add_all(segments)
    _finish_run(db, run, {"segment_count": len(segments)})
    for row in segments:
        db.refresh(row)
    return {"run_id": run.id, "segments": [
        {c.name: getattr(row, c.name) for c in row.__table__.columns if c.name not in ("business",)}
        for row in segments
    ]}


@router.post("/strategy/generate")
async def generate_strategy(payload: StrategyRequest, db: Session = Depends(get_db), settings: Settings = Depends(get_settings)):
    business = _business(db, payload.business_id)
    run = _run(db, business, "strategy_agent", settings)
    findings = _latest_findings(db, business.id)
    try:
        generated = await generate_marketing_strategy(
            ollama_client=OllamaClient(settings),
            business=business,
            findings=findings,
            goal=payload.goal,
        )
    except (OllamaUnavailableError, WorkspaceAIError) as exc:
        _fail_run(db, run, exc)

    recommendation = generated.strategy
    row = MarketingStrategy(
        business_id=business.id,
        agent_run_id=run.id,
        title=recommendation.title,
        positioning=recommendation.positioning,
        recommended_channels=[channel.model_dump() for channel in recommendation.recommended_channels],
        key_messages=recommendation.key_messages,
        assumptions=recommendation.assumptions,
        risks=recommendation.risks,
    )
    db.add(row)
    db.flush()
    db.add(Approval(
        business_id=business.id,
        entity_type="strategy",
        entity_id=row.id,
        title=row.title,
        recommendation="Review and approve this AI-generated strategy before acting on it.",
        reasoning=row.positioning,
        sources=_approval_sources(findings),
        assumptions=row.assumptions,
        risks=row.risks,
    ))
    _finish_run(db, run, {"strategy_id": row.id})
    db.refresh(row)
    return {"run_id": run.id, "strategy": row}


@router.post("/budget/simulate")
async def simulate_budget(payload: BudgetRequest, db: Session = Depends(get_db), settings: Settings = Depends(get_settings)):
    business = _business(db, payload.business_id)
    total = Decimal(str(payload.monthly_budget if payload.monthly_budget is not None else business.monthly_budget))
    if total <= 0:
        raise HTTPException(status_code=422, detail="Monthly budget must be greater than zero.")
    findings = _latest_findings(db, business.id)
    records = _performance_records(db, business.id, business.currency)
    imported_records = [row for row in records if row["source"] == "csv_import"]
    baseline = imported_records or [
        row for row in records
        if row["currency"] == business.currency
    ]
    historical_totals = _performance_totals(baseline, business.currency)
    run = _run(db, business, "budget_agent", settings)
    try:
        generated = await generate_budget_plan(
            ollama_client=OllamaClient(settings),
            business=business,
            findings=findings,
            monthly_budget=str(total),
            scenario=payload.scenario,
            performance_context={"records": baseline[:100], "totals": historical_totals},
        )
    except (OllamaUnavailableError, WorkspaceAIError) as exc:
        _fail_run(db, run, exc)

    channels = [channel.model_dump() for channel in generated.channel_allocations]
    allocations = _allocate_budget(total, channels)
    has_performance_baseline = historical_totals["spend"] > 0
    estimated_clicks = 0
    estimated_conversions = 0
    estimated_cac = None
    estimated_roas = None
    assumptions = list(generated.assumptions)
    if historical_totals["spend"] > 0:
        spend = float(historical_totals["spend"])
        estimated_clicks = round(float(total) * int(historical_totals["clicks"]) / spend)
        estimated_conversions = round(float(total) * int(historical_totals["conversions"]) / spend)
        if historical_totals["conversions"]:
            estimated_cac = Decimal(str(round(spend / int(historical_totals["conversions"]), 2)))
        estimated_roas = round(float(historical_totals["revenue"]) / spend, 2)
        assumptions.append("Forecasts linearly extrapolate observed campaign metrics and are not guarantees.")
    else:
        assumptions.append("No verified campaign performance data is available; performance forecasts are omitted.")

    row = Budget(
        business_id=business.id,
        scenario=payload.scenario,
        total_budget=total,
        channel_allocations=allocations,
        estimated_clicks=estimated_clicks,
        estimated_conversions=estimated_conversions,
        estimated_cac=estimated_cac,
        estimated_roas=estimated_roas,
        is_estimate=True,
        assumptions={
            "recommendation": generated.recommendation,
            "assumptions": assumptions,
            "risks": generated.risks,
            "performance_source_count": len(baseline),
        },
    )
    db.add(row)
    db.flush()
    db.add(Approval(
        business_id=business.id,
        entity_type="budget",
        entity_id=row.id,
        title=f"{payload.scenario.title()} monthly budget",
        recommendation=generated.recommendation,
        reasoning="Review this AI-recommended allocation and its assumptions before committing spend.",
        sources=_approval_sources(findings),
        assumptions=assumptions,
        risks=generated.risks,
    ))
    _finish_run(db, run, {"budget_id": row.id})
    db.refresh(row)
    return {
        "id": row.id, "scenario": row.scenario, "total_budget": float(row.total_budget),
        "channel_allocations": row.channel_allocations,
        "estimated_clicks": row.estimated_clicks if has_performance_baseline else None,
        "estimated_conversions": row.estimated_conversions if has_performance_baseline else None,
        "estimated_cac": float(row.estimated_cac) if row.estimated_cac is not None else None,
        "estimated_roas": row.estimated_roas if has_performance_baseline else None,
        "is_estimate": True,
        "assumptions": row.assumptions,
        "risks": generated.risks,
    }


@router.post("/campaigns/generate")
async def generate_campaigns(payload: CampaignRequest, db: Session = Depends(get_db), settings: Settings = Depends(get_settings)):
    business = _business(db, payload.business_id)
    run = _run(db, business, "campaign_agent", settings)
    findings = _latest_findings(db, business.id)
    latest_strategy = db.scalar(
        select(MarketingStrategy)
        .where(
            MarketingStrategy.business_id == business.id,
            MarketingStrategy.status != "rejected",
        )
        .order_by(MarketingStrategy.created_at.desc())
        .limit(1)
    )
    latest_audiences = db.scalars(
        select(AudienceSegment)
        .where(AudienceSegment.business_id == business.id)
        .order_by(AudienceSegment.created_at.desc())
        .limit(3)
    ).all()
    strategy_context = None
    if latest_strategy is not None:
        strategy_context = {
            "title": latest_strategy.title,
            "positioning": latest_strategy.positioning,
            "recommended_channels": latest_strategy.recommended_channels,
            "key_messages": latest_strategy.key_messages,
        }
    audience_context = [
        {
            "segment_name": row.segment_name,
            "persona_name": row.persona_name,
            "summary": row.summary,
            "preferred_channels": row.preferred_channels,
        }
        for row in latest_audiences
    ]
    try:
        generated = await generate_campaign_drafts(
            ollama_client=OllamaClient(settings),
            business=business,
            findings=findings,
            quantity=payload.quantity,
            preferred_channel=payload.channel,
            strategy_context=strategy_context,
            audience_context=audience_context,
        )
    except (OllamaUnavailableError, WorkspaceAIError) as exc:
        _fail_run(db, run, exc)

    rows = [
        Campaign(
            business_id=business.id,
            agent_run_id=run.id,
            name=draft.name,
            channel=draft.channel,
            asset_type=payload.asset_type,
            headline=draft.headline,
            body_copy=draft.body_copy,
            call_to_action=draft.call_to_action,
            creative_concept=draft.creative_concept,
        )
        for draft in generated.campaign_drafts
    ]
    db.add_all(rows)
    for campaign in rows:
        db.flush()
        db.add(Approval(
            business_id=business.id,
            entity_type="campaign",
            entity_id=campaign.id,
            title=campaign.name,
            recommendation="Approve this campaign draft for founder review.",
            reasoning=campaign.creative_concept or "",
            sources=_approval_sources(findings),
            assumptions=["AI-generated copy requires factual claims review", "No external publishing occurs automatically"],
            risks=["Brand tone may need adjustment", "Claims must match evidence"],
        ))
    _finish_run(db, run, {"campaign_count": len(rows)})
    for row in rows:
        db.refresh(row)
    return {"run_id": run.id, "campaigns": rows}


@router.get("/campaigns")
def list_campaigns(business_id: str, db: Session = Depends(get_db)):
    _business(db, business_id)
    rejected_campaigns = select(Approval.entity_id).where(
        Approval.entity_type == "campaign",
        Approval.decision == "rejected",
    )
    rows = db.scalars(
        select(Campaign)
        .where(Campaign.business_id == business_id, Campaign.id.not_in(rejected_campaigns))
        .order_by(Campaign.created_at.desc())
    ).all()
    return list(rows)


@router.get("/approvals")
def list_approvals(business_id: str | None = None, db: Session = Depends(get_db)):
    stmt = (
        select(Approval)
        .where(Approval.decision != "rejected")
        .order_by(Approval.created_at.desc())
    )
    if business_id:
        stmt = stmt.where(Approval.business_id == business_id)
    return list(db.scalars(stmt).all())


@router.post("/approvals/{approval_id}")
def decide_approval(approval_id: str, payload: ApprovalRequest, db: Session = Depends(get_db)):
    approval = db.get(Approval, approval_id)
    if approval is None:
        raise HTTPException(status_code=404, detail="Approval not found.")
    entity_models = {
        "campaign": Campaign,
        "strategy": MarketingStrategy,
        "budget": Budget,
    }
    entity_model = entity_models.get(approval.entity_type)
    entity = db.get(entity_model, approval.entity_id) if entity_model is not None else None
    if entity is not None:
        if payload.decision == "rejected" and approval.entity_type == "campaign":
            db.delete(entity)
        else:
            entity.status = payload.decision
    approval.decision = payload.decision
    approval.reviewer_note = payload.reviewer_note
    approval.decided_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(approval)
    return approval


@router.post("/performance/import")
async def import_performance(
    business_id: str,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    _business(db, business_id)
    content = await file.read()
    if len(content) > 5_242_880:
        raise HTTPException(status_code=413, detail="CSV exceeds 5 MB limit.")
    try:
        text = content.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise HTTPException(status_code=422, detail="CSV must use UTF-8 encoding.") from exc
    reader = csv.DictReader(io.StringIO(text), strict=True)
    required = {"campaign_name", "channel", "spend", "impressions", "clicks", "conversions", "revenue"}
    try:
        fieldnames = reader.fieldnames or []
        parsed_rows = list(reader)
    except csv.Error as exc:
        raise HTTPException(status_code=422, detail="CSV contains malformed quoting or rows.") from exc
    normalized_names = [name.strip().casefold() for name in fieldnames if name and name.strip()]
    if len(normalized_names) != len(set(normalized_names)):
        raise HTTPException(status_code=422, detail="CSV column names must be unique.")
    columns = {
        name.strip().casefold(): name
        for name in fieldnames
        if name and name.strip()
    }
    if not required.issubset(columns):
        raise HTTPException(status_code=422, detail=f"CSV requires columns: {', '.join(sorted(required))}")
    count = 0
    for row_number, row in enumerate(parsed_rows, start=2):
        if None in row:
            db.rollback()
            raise HTTPException(status_code=422, detail=f"Unexpected extra value on CSV row {row_number}.")
        values = {key: (row.get(column) or "").strip() for key, column in columns.items()}
        try:
            spend = Decimal(values["spend"])
            impressions = int(values["impressions"])
            clicks = int(values["clicks"])
            conversions = int(values["conversions"])
            revenue = Decimal(values["revenue"])
            if not spend.is_finite() or not revenue.is_finite():
                raise ValueError("CSV amounts must be finite numbers.")
            if min(spend, revenue, impressions, clicks, conversions) < 0:
                raise ValueError("CSV metrics cannot be negative.")
            if max(spend, revenue) > Decimal("999999999999.99"):
                raise ValueError("CSV amounts exceed supported precision.")
            if max(impressions, clicks, conversions) > 9_223_372_036_854_775_807:
                raise ValueError("CSV counts exceed supported precision.")
        except (InvalidOperation, ValueError, TypeError) as exc:
            db.rollback()
            raise HTTPException(
                status_code=422,
                detail=f"Invalid numeric value on CSV row {row_number}.",
            ) from exc
        if not values["campaign_name"] or not values["channel"]:
            db.rollback()
            raise HTTPException(
                status_code=422,
                detail=f"Campaign name and channel are required on CSV row {row_number}.",
            )
        metric = CampaignMetric(
            business_id=business_id,
            campaign_name=values["campaign_name"],
            channel=values["channel"],
            spend=spend,
            impressions=impressions,
            clicks=clicks,
            conversions=conversions,
            revenue=revenue,
            ctr=(clicks / impressions) if impressions else 0,
            cpc=(spend / clicks) if clicks else Decimal("0"),
            cac=(spend / conversions) if conversions else None,
            roas=float(revenue / spend) if spend else 0,
        )
        db.add(metric)
        count += 1
    db.commit()
    return {"imported": count}


@router.get("/performance/summary")
def performance_summary(business_id: str, db: Session = Depends(get_db)):
    business = _business(db, business_id)
    records = _performance_records(db, business_id, business.currency)
    currencies = sorted({str(record["currency"]) for record in records})
    campaign_groups: dict[tuple[str, str, str], list[dict[str, Any]]] = {}
    for record in records:
        key = (
            str(record["currency"]),
            str(record["channel"]),
            str(record["campaign_name"]),
        )
        campaign_groups.setdefault(key, []).append(record)
    summaries = []
    for currency in currencies:
        currency_records = [record for record in records if record["currency"] == currency]
        totals = _performance_totals(currency_records, currency)
        spend = float(totals["spend"])
        revenue = float(totals["revenue"])
        impressions = int(totals["impressions"])
        clicks = int(totals["clicks"])
        conversions = int(totals["conversions"])
        summaries.append({
            "currency": currency,
            "row_count": len(currency_records),
            "spend": spend,
            "revenue": revenue,
            "impressions": impressions,
            "clicks": clicks,
            "conversions": conversions,
            "ctr": (clicks / impressions) if impressions else 0,
            "cpc": (spend / clicks) if clicks else 0,
            "cac": (spend / conversions) if conversions else None,
            "roas": (revenue / spend) if spend else 0,
        })
    campaigns = []
    for (currency, channel, campaign_name), campaign_records in sorted(campaign_groups.items()):
        totals = _performance_totals(campaign_records, currency)
        spend = float(totals["spend"])
        revenue = float(totals["revenue"])
        impressions = int(totals["impressions"])
        clicks = int(totals["clicks"])
        conversions = int(totals["conversions"])
        campaigns.append({
            "currency": currency,
            "channel": channel,
            "campaign_name": campaign_name,
            "spend": spend,
            "revenue": revenue,
            "impressions": impressions,
            "clicks": clicks,
            "conversions": conversions,
            "ctr": (clicks / impressions) if impressions else 0,
            "roas": (revenue / spend) if spend else 0,
            "sources": sorted({str(record["source"]) for record in campaign_records}),
        })
    return {
        "row_count": len(records),
        "currencies": summaries,
        "campaigns": campaigns,
    }


@router.post("/performance/analyze")
async def analyze_performance(
    payload: BusinessRequest,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    business = _business(db, payload.business_id)
    records = _performance_records(db, business.id, business.currency)
    if not records:
        raise HTTPException(
            status_code=422,
            detail="Import campaign metrics or sync a connected ad account before requesting analysis.",
        )
    run = _run(db, business, "performance_analyst", settings)
    try:
        analysis = await generate_performance_analysis(
            ollama_client=OllamaClient(settings),
            business=business,
            metrics=records,
        )
    except (OllamaUnavailableError, WorkspaceAIError) as exc:
        _fail_run(db, run, exc)

    sources = sorted({str(record["source"]) for record in records})
    result = {
        "run_id": run.id,
        "record_count": len(records),
        "sources": sources,
        "data_updated_at": _latest_measurement(records).isoformat(),
        "summary": analysis.summary,
        "insights": [insight.model_dump() for insight in analysis.insights],
    }
    _finish_run(db, run, result)
    return result


@router.get("/performance/latest")
def latest_performance_analysis(business_id: str, db: Session = Depends(get_db)):
    business = _business(db, business_id)
    records = _performance_records(db, business_id, business.currency)
    latest_measurement = _latest_measurement(records)
    if latest_measurement is None:
        return None

    latest_run = db.scalar(
        select(AgentRun)
        .where(
            AgentRun.business_id == business_id,
            AgentRun.agent_name == "performance_analyst",
            AgentRun.status == "completed",
        )
        .order_by(AgentRun.finished_at.desc())
        .limit(1)
    )
    if latest_run is None or not latest_run.output_payload:
        return None

    analyzed_measurement = latest_run.output_payload.get("data_updated_at")
    if not analyzed_measurement:
        return None
    analyzed_at = datetime.fromisoformat(analyzed_measurement)
    if analyzed_at.tzinfo is None:
        analyzed_at = analyzed_at.replace(tzinfo=timezone.utc)
    if analyzed_at < latest_measurement:
        return None
    return latest_run.output_payload
