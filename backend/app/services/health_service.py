"""Health check service probing PostgreSQL and Ollama availability."""

import httpx
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.schemas.health import ComponentHealth, HealthResponse


async def check_ollama(settings: Settings) -> ComponentHealth:
    """Check whether the local Ollama runtime is reachable without failing the app."""
    url = f"{settings.ollama_base_url.rstrip('/')}/api/tags"
    try:
        async with httpx.AsyncClient(timeout=settings.ollama_health_timeout_seconds) as client:
            response = await client.get(url)
        if response.status_code == 200:
            payload = response.json()
            model_count = len(payload.get("models", []))
            return ComponentHealth(
                status="healthy",
                detail=f"Reachable ({model_count} local model(s) registered)",
            )
        return ComponentHealth(
            status="degraded",
            detail=f"Ollama responded with HTTP {response.status_code}",
        )
    except httpx.HTTPError as exc:
        return ComponentHealth(
            status="unavailable",
            detail=f"Ollama unreachable: {type(exc).__name__}",
        )


def check_database(db: Session) -> ComponentHealth:
    """Verify database connectivity via a lightweight parameterized query."""
    try:
        db.execute(text("SELECT 1"))
        return ComponentHealth(status="healthy", detail="Connected")
    except Exception as exc:  # noqa: BLE001
        return ComponentHealth(status="unavailable", detail=f"Database error: {type(exc).__name__}")


async def get_system_health(db: Session, settings: Settings) -> HealthResponse:
    """Aggregate API, database, and Ollama runtime health."""
    db_health = check_database(db)
    ollama_health = await check_ollama(settings)
    overall = "ok" if db_health.status == "healthy" else "degraded"

    return HealthResponse(
        status=overall,
        app_name=settings.app_name,
        environment=settings.app_env,
        database=db_health,
        ollama=ollama_health,
        configured_main_model=settings.ollama_main_model,
    )
