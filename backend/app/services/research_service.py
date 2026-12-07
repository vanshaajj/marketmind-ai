"""Service coordinating Research Agent runs, persistence, and audit logging."""

from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.models.entities import AgentRun, AuditLog, Business, MarketResearch
from app.schemas.research import ResearchRunRequest
from app.security.url_safety import UnsafeURLError, validate_public_http_url
from app.services.ollama_client import OllamaClient, OllamaUnavailableError
from app.workflows.research_workflow import NoResearchSourcesError, build_research_graph


class BusinessNotFoundError(LookupError):
    """Raised when the requested business profile does not exist."""


def _prepare_source_urls(business: Business, payload: ResearchRunRequest) -> list[tuple[str, bool]]:
    """Validate and deduplicate URLs submitted for research."""
    raw_pairs: list[tuple[str, bool]] = []
    if business.website_url:
        raw_pairs.append((business.website_url, False))
    for url in payload.competitor_urls:
        if url.strip():
            raw_pairs.append((url.strip(), False))
    for url in payload.additional_urls:
        if url.strip():
            raw_pairs.append((url.strip(), False))
    for url in payload.rss_urls:
        if url.strip():
            raw_pairs.append((url.strip(), True))

    seen: set[str] = set()
    validated: list[tuple[str, bool]] = []
    for url, is_rss in raw_pairs:
        safe_url = validate_public_http_url(url, resolve_dns=False)
        if safe_url not in seen:
            seen.add(safe_url)
            validated.append((safe_url, is_rss))
    return validated


async def execute_research_run(
    db: Session,
    settings: Settings,
    payload: ResearchRunRequest,
    *,
    ollama_client: Optional[OllamaClient] = None,
    resolve_dns: bool = True,
) -> tuple[AgentRun, list[MarketResearch], list[str]]:
    """Execute the LangGraph Research Agent and persist evidence and audit records."""
    business = db.get(Business, payload.business_id)
    if business is None:
        raise BusinessNotFoundError("Business profile not found.")

    source_urls = _prepare_source_urls(business, payload)
    if not source_urls and not (payload.founder_notes and payload.founder_notes.strip()):
        raise NoResearchSourcesError(
            "Add at least one public URL, RSS feed, or founder note before running research."
        )

    run = AgentRun(
        business_id=business.id,
        agent_name="research_agent",
        model_name=settings.ollama_main_model,
        status="running",
        input_payload={
            "competitor_urls": payload.competitor_urls,
            "rss_urls": payload.rss_urls,
            "additional_urls": payload.additional_urls,
            "has_founder_notes": bool(payload.founder_notes and payload.founder_notes.strip()),
            "focus_topics": payload.focus_topics,
        },
    )
    db.add(run)
    db.commit()
    db.refresh(run)

    client = ollama_client or OllamaClient(settings)
    graph = build_research_graph(settings, client, resolve_dns=resolve_dns)

    try:
        final_state = await graph.ainvoke(
            {
                "business_context": {
                    "id": business.id,
                    "name": business.name,
                    "industry": business.industry,
                    "location": business.location,
                    "target_market": business.target_market,
                    "customer_type": business.customer_type,
                    "business_objective": business.business_objective,
                },
                "source_urls": source_urls,
                "founder_notes": payload.founder_notes,
                "focus_topics": list(payload.focus_topics),
            }
        )
    except (OllamaUnavailableError, UnsafeURLError, NoResearchSourcesError, Exception) as exc:
        run.status = "failed"
        run.error_message = str(exc)
        run.finished_at = datetime.now(timezone.utc)
        db.add(
            AuditLog(
                business_id=business.id,
                actor="research_agent",
                action="research.failed",
                entity_type="agent_run",
                entity_id=run.id,
                details={"error": str(exc)},
            )
        )
        db.commit()
        raise

    saved_findings: list[MarketResearch] = []
    for item in final_state.get("findings", []):
        row = MarketResearch(
            business_id=business.id,
            agent_run_id=run.id,
            topic=item["topic"],
            finding=item["finding"],
            source_title=item["source_title"],
            source_url=item["source_url"],
            published_at=item["published_at"],
            retrieved_at=item["retrieved_at"],
            supporting_excerpt=item["supporting_excerpt"],
            evidence_quality=item["evidence_quality"],
            claim_type=item["claim_type"],
        )
        db.add(row)
        saved_findings.append(row)

    warnings = [f"{w.url}: {w.reason}" for w in final_state.get("warnings", [])]
    run.status = "completed"
    run.finished_at = datetime.now(timezone.utc)
    run.output_payload = {
        "documents_collected": len(final_state.get("documents", [])),
        "passages_indexed": len(final_state.get("passages", [])),
        "findings_saved": len(saved_findings),
        "warnings": warnings,
    }

    db.add(
        AuditLog(
            business_id=business.id,
            actor="research_agent",
            action="research.completed",
            entity_type="agent_run",
            entity_id=run.id,
            details=run.output_payload,
        )
    )
    db.commit()

    for row in saved_findings:
        db.refresh(row)
    db.refresh(run)
    return run, saved_findings, warnings


def get_research_for_business(
    db: Session, business_id: str
) -> tuple[list[MarketResearch], Optional[AgentRun]]:
    """Return stored research findings and latest research run for a business."""
    business = db.get(Business, business_id)
    if business is None:
        raise BusinessNotFoundError("Business profile not found.")

    findings_stmt = (
        select(MarketResearch)
        .where(MarketResearch.business_id == business_id)
        .order_by(MarketResearch.created_at.desc())
    )
    run_stmt = (
        select(AgentRun)
        .where(AgentRun.business_id == business_id, AgentRun.agent_name == "research_agent")
        .order_by(AgentRun.started_at.desc())
        .limit(1)
    )
    return list(db.scalars(findings_stmt).all()), db.scalar(run_stmt)
