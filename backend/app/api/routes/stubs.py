"""Functional audience, strategy, budget, campaign, approval, and analytics APIs."""

from datetime import datetime, timezone
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.db.session import get_db
from app.models.entities import (
    AgentRun, Approval, AudienceSegment, Budget, Business, Campaign,
    CampaignMetric, MarketingStrategy,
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
    monthly_budget: float | None = None


class CampaignRequest(BusinessRequest):
    channel: str = "Social"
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
        status="completed",
        finished_at=datetime.now(timezone.utc),
        output_payload={},
    )
    db.add(run)
    db.flush()
    return run


@router.post("/audience/generate")
def generate_audience(payload: AudienceRequest, db: Session = Depends(get_db), settings: Settings = Depends(get_settings)):
    business = _business(db, payload.business_id)
    run = _run(db, business, "audience_agent", settings)
    segments = []
    labels = ["High-intent buyers", "Growth-oriented evaluators"]
    for index in range(payload.segment_count):
        label = labels[index] if index < len(labels) else f"Target segment {index + 1}"
        row = AudienceSegment(
            business_id=business.id,
            agent_run_id=run.id,
            segment_name=label,
            persona_name=f"{business.industry} decision maker {index + 1}",
            summary=f"{business.target_market} stakeholders seeking measurable progress toward {business.business_objective.lower()}.",
            pain_points=["Slow results", "Limited budget clarity", "Difficulty proving ROI"],
            buying_triggers=["Visible quick win", "Clear measurable outcome", "Low implementation risk"],
            preferred_channels=["Email", "LinkedIn", "Founder-led webinars"],
            assumptions=["Segment willingness should be validated with real outreach.", "Channel preference is an estimate until campaign data is available."],
        )
        db.add(row)
        segments.append(row)
    run.output_payload = {"segment_count": len(segments)}
    db.commit()
    for row in segments:
        db.refresh(row)
    return {"run_id": run.id, "segments": [
        {c.name: getattr(row, c.name) for c in row.__table__.columns if c.name not in ("business",)}
        for row in segments
    ]}


@router.post("/strategy/generate")
def generate_strategy(payload: StrategyRequest, db: Session = Depends(get_db), settings: Settings = Depends(get_settings)):
    business = _business(db, payload.business_id)
    run = _run(db, business, "strategy_agent", settings)
    channels = [
        {"channel": "Founder-led content", "purpose": "Build trust", "share": 35},
        {"channel": "Email", "purpose": "Nurture and convert", "share": 30},
        {"channel": "Paid acquisition", "purpose": "Test and scale", "share": 25},
        {"channel": "Partners", "purpose": "Expand distribution", "share": 10},
    ]
    row = MarketingStrategy(
        business_id=business.id,
        agent_run_id=run.id,
        title=f"{business.industry} growth strategy",
        positioning=f"Position {business.name} as the practical, evidence-led choice for {business.target_market}.",
        recommended_channels=channels,
        key_messages=[
            "Start with the outcome and prove value quickly.",
            "Use transparent, auditable decisions.",
            "Keep implementation realistic for the current budget.",
        ],
        assumptions=["Channel economics must be measured and revised.", "The strategy is a starting plan, not a guaranteed outcome."],
    )
    db.add(row)
    db.flush()
    db.add(Approval(
        business_id=business.id,
        entity_type="strategy",
        entity_id=row.id,
        title=row.title,
        recommendation="Approve this strategy for a measured test.",
        reasoning=row.positioning,
        sources=[],
        assumptions=row.assumptions,
        risks=["Channel performance may differ", "The plan needs real customer validation"],
    ))
    run.output_payload = {"strategy_id": row.id}
    db.commit()
    db.refresh(row)
    return {"run_id": run.id, "strategy": row}


@router.post("/budget/simulate")
def simulate_budget(payload: BudgetRequest, db: Session = Depends(get_db), settings: Settings = Depends(get_settings)):
    business = _business(db, payload.business_id)
    total = Decimal(str(payload.monthly_budget or business.monthly_budget))
    shares = {"Email": 0.20, "Social": 0.30, "Search": 0.35, "Content": 0.15}
    if payload.scenario == "conservative":
        shares, ctr, conversion_rate, clicks_per_1000 = {"Email": 0.25, "Social": 0.25, "Search": 0.35, "Content": 0.15}, 0.018, 0.018, 18
    elif payload.scenario == "optimistic":
        shares, ctr, conversion_rate, clicks_per_1000 = {"Email": 0.15, "Social": 0.35, "Search": 0.40, "Content": 0.10}, 0.032, 0.035, 32
    else:
        ctr, conversion_rate, clicks_per_1000 = 0.025, 0.025, 25

    allocations = {channel: float(total * Decimal(str(share))) for channel, share in shares.items()}
    budget_per_click = float(total) / max(clicks_per_1000 * 10, 1)
    estimated_clicks = int(clicks_per_1000 * 10)
    estimated_conversions = max(1, int(estimated_clicks * conversion_rate))
    cac = Decimal(str(round(float(total) / estimated_conversions, 2)))
    roas = round((estimated_conversions * 100.0) / float(total), 2) if total else 0.0

    row = Budget(
        business_id=business.id,
        scenario=payload.scenario,
        total_budget=total,
        channel_allocations=allocations,
        estimated_clicks=estimated_clicks,
        estimated_conversions=estimated_conversions,
        estimated_cac=cac,
        estimated_roas=roas,
        assumptions={"ctr": ctr, "conversion_rate": conversion_rate, "estimated_order_value": 100},
    )
    db.add(row)
    db.flush()
    db.add(Approval(
        business_id=business.id,
        entity_type="budget",
        entity_id=row.id,
        title=f"{payload.scenario.title()} monthly budget",
        recommendation=f"Test {total} across the proposed channel allocation.",
        reasoning="Allocation and projections are deterministic estimates, not guaranteed returns.",
        sources=[],
        assumptions=[f"CTR assumption: {ctr}", f"Conversion assumption: {conversion_rate}", "Average order value: 100"],
        risks=["CAC and ROAS are uncertain", "Past performance may not predict future results"],
    ))
    db.commit()
    db.refresh(row)
    return {
        "id": row.id, "scenario": row.scenario, "total_budget": float(row.total_budget),
        "channel_allocations": row.channel_allocations,
        "estimated_clicks": row.estimated_clicks,
        "estimated_conversions": row.estimated_conversions,
        "estimated_cac": float(row.estimated_cac or 0),
        "estimated_roas": row.estimated_roas,
        "is_estimate": True,
        "assumptions": row.assumptions,
    }


@router.post("/campaigns/generate")
def generate_campaigns(payload: CampaignRequest, db: Session = Depends(get_db), settings: Settings = Depends(get_settings)):
    business = _business(db, payload.business_id)
    run = _run(db, business, "campaign_agent", settings)
    rows = []
    for index in range(payload.quantity):
        campaign = Campaign(
            business_id=business.id,
            agent_run_id=run.id,
            name=f"{business.name} {payload.channel} draft {index + 1}",
            channel=payload.channel,
            asset_type=payload.asset_type,
            headline=f"Move faster toward {business.business_objective.lower()}",
            body_copy=f"For {business.target_market}, {business.name} offers a practical path to measurable progress. Start with a focused plan tailored to {business.industry}.",
            call_to_action="Request a consultation",
            creative_concept=f"Outcome-led proof focused on the needs of {business.target_market}.",
        )
        db.add(campaign)
        rows.append(campaign)
        db.flush()
        db.add(Approval(
            business_id=business.id,
            entity_type="campaign",
            entity_id=campaign.id,
            title=campaign.name,
            recommendation="Approve this campaign draft for founder review.",
            reasoning=campaign.creative_concept or "",
            sources=[],
            assumptions=["Generated copy requires factual claims review", "No external publishing occurs automatically"],
            risks=["Brand tone may need adjustment", "Claims must match evidence"],
        ))
    run.output_payload = {"campaign_count": len(rows)}
    db.commit()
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
    if payload.decision == "rejected" and approval.entity_type == "campaign":
        campaign = db.get(Campaign, approval.entity_id)
        if campaign is not None:
            db.delete(campaign)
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
    import csv, io
    text = content.decode("utf-8-sig")
    reader = csv.DictReader(io.StringIO(text))
    required = {"campaign_name", "channel", "spend", "impressions", "clicks", "conversions", "revenue"}
    if not reader.fieldnames or not required.issubset(set(reader.fieldnames)):
        raise HTTPException(status_code=422, detail=f"CSV requires columns: {', '.join(sorted(required))}")
    count = 0
    for row in reader:
        spend = Decimal(row["spend"])
        impressions = int(row["impressions"])
        clicks = int(row["clicks"])
        conversions = int(row["conversions"])
        revenue = Decimal(row["revenue"])
        metric = CampaignMetric(
            business_id=business_id,
            campaign_name=row["campaign_name"],
            channel=row["channel"],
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
    _business(db, business_id)
    rows = db.scalars(select(CampaignMetric).where(CampaignMetric.business_id == business_id)).all()
    spend = sum((row.spend for row in rows), Decimal("0"))
    revenue = sum((row.revenue for row in rows), Decimal("0"))
    impressions = sum(row.impressions for row in rows)
    clicks = sum(row.clicks for row in rows)
    conversions = sum(row.conversions for row in rows)
    return {
        "row_count": len(rows),
        "spend": float(spend),
        "revenue": float(revenue),
        "impressions": impressions,
        "clicks": clicks,
        "conversions": conversions,
        "ctr": (clicks / impressions) if impressions else 0,
        "cpc": float(spend / clicks) if clicks else 0,
        "cac": float(spend / conversions) if conversions else None,
        "roas": float(revenue / spend) if spend else 0,
    }
