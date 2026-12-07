"""LangGraph workflow orchestrating SSRF-safe retrieval, RAG, and Research Agent synthesis."""

from typing import Any, Optional, TypedDict

from langgraph.graph import END, START, StateGraph

from app.agents.research_agent import run_research_analysis
from app.core.config import Settings
from app.services.ollama_client import OllamaClient
from app.services.rag_retriever import (
    RetrievedPassage,
    SourceDocument,
    retrieve_relevant_passages,
)
from app.services.research_fetcher import FetchWarning, collect_research_sources


class NoResearchSourcesError(ValueError):
    """Raised when no readable sources or founder notes are available to analyze."""


class ResearchGraphState(TypedDict, total=False):
    """Typed state passed across LangGraph research nodes."""

    business_context: dict[str, Any]
    source_urls: list[tuple[str, bool]]
    founder_notes: Optional[str]
    focus_topics: list[str]
    documents: list[SourceDocument]
    warnings: list[FetchWarning]
    passages: list[RetrievedPassage]
    findings: list[dict[str, Any]]


def build_research_graph(settings: Settings, ollama_client: OllamaClient, *, resolve_dns: bool = True):
    """Compile a LangGraph StateGraph for the MARKETMIND AI research pipeline."""

    async def collect_sources_node(state: ResearchGraphState) -> ResearchGraphState:
        docs, warnings = await collect_research_sources(
            urls=state.get("source_urls", []),
            founder_notes=state.get("founder_notes"),
            settings=settings,
            resolve_dns=resolve_dns,
        )
        if not docs:
            raise NoResearchSourcesError(
                "No readable content could be retrieved from the provided URLs or notes."
            )
        return {"documents": docs, "warnings": warnings}

    async def retrieve_passages_node(state: ResearchGraphState) -> ResearchGraphState:
        biz = state["business_context"]
        topics = " ".join(state.get("focus_topics", ["market", "competitor", "trend"]))
        query = (
            f"{biz['name']} {biz['industry']} {biz['target_market']} "
            f"{biz['business_objective']} {topics}"
        )
        passages = retrieve_relevant_passages(state.get("documents", []), query=query, top_k=10)
        if not passages:
            raise NoResearchSourcesError("Retrieved sources contained no indexable text.")
        return {"passages": passages}

    async def synthesize_findings_node(state: ResearchGraphState) -> ResearchGraphState:
        findings = await run_research_analysis(
            ollama_client=ollama_client,
            business_context=state["business_context"],
            focus_topics=state.get("focus_topics", ["market", "competitor", "trend"]),
            passages=state.get("passages", []),
        )
        return {"findings": findings}

    graph = StateGraph(ResearchGraphState)
    graph.add_node("collect_sources", collect_sources_node)
    graph.add_node("retrieve_passages", retrieve_passages_node)
    graph.add_node("synthesize_findings", synthesize_findings_node)

    graph.add_edge(START, "collect_sources")
    graph.add_edge("collect_sources", "retrieve_passages")
    graph.add_edge("retrieve_passages", "synthesize_findings")
    graph.add_edge("synthesize_findings", END)

    return graph.compile()
