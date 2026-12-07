"""Market research and evidence API endpoints."""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.db.session import get_db
from app.schemas.research import (
    AgentRunSummary,
    MarketResearchItem,
    ResearchListResponse,
    ResearchRunRequest,
    ResearchRunResponse,
)
from app.security.url_safety import UnsafeURLError
from app.services.ollama_client import OllamaUnavailableError
from app.services.research_service import (
    BusinessNotFoundError,
    execute_research_run,
    get_research_for_business,
)
from app.workflows.research_workflow import NoResearchSourcesError

router = APIRouter(prefix="/api/research", tags=["research"])


@router.post("/run", response_model=ResearchRunResponse, status_code=status.HTTP_201_CREATED)
async def run_research(
    payload: ResearchRunRequest,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> ResearchRunResponse:
    """Start the LangGraph Research Agent and store cited evidence."""
    try:
        run, findings, warnings = await execute_research_run(db, settings, payload)
    except BusinessNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except UnsafeURLError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except NoResearchSourcesError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except OllamaUnavailableError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc

    return ResearchRunResponse(
        run=AgentRunSummary.model_validate(run),
        findings=[MarketResearchItem.model_validate(item) for item in findings],
        warnings=warnings,
    )


@router.get("/{business_id}", response_model=ResearchListResponse)
def get_research(business_id: str, db: Session = Depends(get_db)) -> ResearchListResponse:
    """Retrieve stored research findings and latest agent run for a business."""
    try:
        findings, latest_run = get_research_for_business(db, business_id)
    except BusinessNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc

    return ResearchListResponse(
        business_id=business_id,
        findings=[MarketResearchItem.model_validate(item) for item in findings],
        latest_run=AgentRunSummary.model_validate(latest_run) if latest_run else None,
    )
