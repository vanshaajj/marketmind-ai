"""FastAPI application entrypoint for MARKETMIND AI."""

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import automation, businesses, guide, health, integrations, research, stubs
from app.core.config import get_settings
from app.db.base import Base
from app.db.session import engine
from app.models import entities  # noqa: F401
from app.services.ad_platforms import initialize_local_encryption_key


def create_app() -> FastAPI:
    """Create and configure the FastAPI application instance."""
    settings = get_settings()

    Base.metadata.create_all(bind=engine)

    @asynccontextmanager
    async def lifespan(_application: FastAPI):
        initialize_local_encryption_key(settings)
        yield

    application = FastAPI(
        title=settings.app_name,
        version="0.1.0",
        description=(
            "Free, local-first, auditable multi-agent AI marketing platform "
            "built with FastAPI, PostgreSQL, LangGraph, and Ollama."
        ),
        lifespan=lifespan,
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
    )

    application.include_router(health.router)
    application.include_router(businesses.router)
    application.include_router(research.router)
    application.include_router(automation.router)
    application.include_router(integrations.router)
    application.include_router(guide.router)
    application.include_router(stubs.router)

    return application


app = create_app()
