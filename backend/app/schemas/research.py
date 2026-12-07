"""Pydantic schemas for Research Agent execution and evidence retrieval."""

from datetime import datetime
from typing import Any, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field


ResearchTopic = Literal["market", "competitor", "trend"]
EvidenceQuality = Literal["high", "medium", "low"]
ClaimType = Literal["observed", "inferred", "estimated"]


class ResearchRunRequest(BaseModel):
    """Input payload for POST /api/research/run."""

    business_id: str = Field(..., min_length=1, max_length=36)
    competitor_urls: list[str] = Field(default_factory=list, max_length=10)
    rss_urls: list[str] = Field(default_factory=list, max_length=10)
    additional_urls: list[str] = Field(default_factory=list, max_length=10)
    founder_notes: Optional[str] = Field(default=None, max_length=16000)
    focus_topics: list[ResearchTopic] = Field(
        default_factory=lambda: ["market", "competitor", "trend"],
        min_length=1,
        max_length=3,
    )


class FullMarketPlanRunRequest(BaseModel):
    """Input for one-click automated planning from a saved business profile."""

    business_id: str = Field(..., min_length=1, max_length=36)


class MarketResearchItem(BaseModel):
    """Auditable research finding stored in PostgreSQL."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    business_id: str
    agent_run_id: Optional[str]
    topic: str
    finding: str
    source_title: str
    source_url: str
    published_at: Optional[datetime]
    retrieved_at: datetime
    supporting_excerpt: str
    evidence_quality: str
    claim_type: str
    created_at: datetime


class AgentRunSummary(BaseModel):
    """Execution metadata for a LangGraph agent run."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    agent_name: str
    model_name: Optional[str]
    status: str
    error_message: Optional[str]
    started_at: datetime
    finished_at: Optional[datetime]
    output_payload: Optional[dict[str, Any]] = None


class ResearchRunResponse(BaseModel):
    """Response returned after executing POST /api/research/run."""

    run: AgentRunSummary
    findings: list[MarketResearchItem]
    warnings: list[str] = []


class ResearchListResponse(BaseModel):
    """Response returned by GET /api/research/{business_id}."""

    business_id: str
    findings: list[MarketResearchItem]
    latest_run: Optional[AgentRunSummary] = None
