"""Health check Pydantic response schemas."""

from typing import Literal, Optional

from pydantic import BaseModel


ServiceState = Literal["healthy", "unavailable", "degraded"]


class ComponentHealth(BaseModel):
    """Status of an individual infrastructure dependency."""

    status: ServiceState
    detail: Optional[str] = None


class HealthResponse(BaseModel):
    """Overall service health payload returned by GET /health."""

    status: Literal["ok", "degraded"]
    app_name: str
    environment: str
    database: ComponentHealth
    ollama: ComponentHealth
    configured_main_model: str
