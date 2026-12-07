"""Health check API route."""

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.db.session import get_db
from app.schemas.health import HealthResponse
from app.services.health_service import get_system_health

router = APIRouter(tags=["health"])


@router.get("/health", response_model=HealthResponse)
async def health_check(
    response: Response,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> HealthResponse:
    """Report backend, PostgreSQL, and local Ollama availability."""
    health = await get_system_health(db, settings)
    if health.database.status != "healthy":
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return health
