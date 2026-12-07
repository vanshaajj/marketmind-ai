"""Tests for RAG retrieval, SSRF-safe research fetching, LangGraph workflow, and /api/research endpoints."""

from datetime import datetime, timezone
import json

import httpx
import pytest
from sqlalchemy import select

from app.core.config import Settings
from app.models.entities import AgentRun, AuditLog, MarketResearch
from app.security.url_safety import UnsafeURLError
from app.services.rag_retriever import SourceDocument, retrieve_relevant_passages
from app.services.research_fetcher import fetch_url_safely


def _create_sample_business(client) -> dict:
    resp = client.post(
        "/api/businesses",
        json={
            "name": "EcoRoast Labs",
            "description": "Zero-waste specialty coffee delivery for remote engineering teams.",
            "industry": "Food & Beverage",
            "location": "Paris, France",
            "target_market": "European remote tech companies",
            "customer_type": "B2B",
            "monthly_budget": 4000,
            "currency": "EUR",
            "business_objective": "Acquire 40 recurring team coffee accounts in Q1.",
            "products": [],
        },
    )
    assert resp.status_code == 201
    return resp.json()


def test_rag_retriever_ranks_matching_passages_highest() -> None:
    """TF-IDF retriever should rank relevant passages above unrelated text."""
    now = datetime.now(timezone.utc)
    docs = [
        SourceDocument(
            source_title="Unrelated Sports Article",
            source_url="https://example.com/sports",
            text="Football championship finals drew stadium crowds and television ratings.",
            retrieved_at=now,
        ),
        SourceDocument(
            source_title="EU Office Coffee Report",
            source_url="https://example.com/coffee",
            text="Remote European startups increasingly buy sustainable specialty coffee subscriptions for team perks.",
            retrieved_at=now,
        ),
    ]
    ranked = retrieve_relevant_passages(docs, query="European sustainable coffee startups", top_k=2)
    assert len(ranked) == 2
    assert ranked[0].source_url == "https://example.com/coffee"
    assert ranked[0].score > ranked[1].score


@pytest.mark.anyio
async def test_fetcher_blocks_redirect_to_private_ip(monkeypatch) -> None:
    """Redirects pointing to loopback/private IPs must be blocked by SSRF checks."""

    async def _fake_get(self, url, **kwargs):
        return httpx.Response(
            status_code=302,
            headers={"location": "http://127.0.0.1:8080/internal"},
            request=httpx.Request("GET", url),
        )

    monkeypatch.setattr(httpx.AsyncClient, "get", _fake_get)
    settings = Settings()

    with pytest.raises(UnsafeURLError):
        await fetch_url_safely("https://public.example.com/start", settings, resolve_dns=False)


@pytest.mark.anyio
async def test_fetcher_parses_rss_feed_items(monkeypatch) -> None:
    """RSS feeds should extract grounded items with publication dates and links."""
    rss_xml = """<?xml version="1.0" encoding="UTF-8"?>
    <rss version="2.0">
      <channel>
        <title>EU Startup Trends</title>
        <item>
          <title>Remote Perks Grow 18% in EU</title>
          <link>https://news.example.com/remote-perks</link>
          <pubDate>Mon, 01 Dec 2026 10:00:00 GMT</pubDate>
          <description>Founders shift office budgets toward curated coffee and wellness boxes.</description>
        </item>
      </channel>
    </rss>"""

    async def _fake_get(self, url, **kwargs):
        return httpx.Response(
            status_code=200,
            headers={"content-type": "application/rss+xml"},
            text=rss_xml,
            request=httpx.Request("GET", url),
        )

    monkeypatch.setattr(httpx.AsyncClient, "get", _fake_get)
    docs = await fetch_url_safely(
        "https://news.example.com/feed.xml",
        Settings(),
        is_rss=True,
        resolve_dns=False,
    )
    assert len(docs) == 1
    assert docs[0].source_url == "https://news.example.com/remote-perks"
    assert docs[0].published_at is not None
    assert "Remote Perks Grow 18%" in docs[0].text


def test_research_run_and_retrieve_persists_grounded_evidence(client, db_session, monkeypatch) -> None:
    """POST /api/research/run should execute LangGraph and persist cited MarketResearch rows."""
    biz = _create_sample_business(client)

    def _fake_dns(url: str, resolve_dns: bool = True) -> str:
        from app.security.url_safety import validate_public_http_url as real_validate

        return real_validate(url, resolve_dns=False)

    monkeypatch.setattr("app.services.research_fetcher.validate_public_http_url", _fake_dns)

    async def _fake_get(self, url, **kwargs):
        return httpx.Response(
            status_code=200,
            headers={"content-type": "text/html"},
            text="<html><head><title>BeanBox Competitor</title></head>"
            "<body><p>BeanBox sells wholesale coffee boxes to EU offices at EUR 180 per month.</p></body></html>",
            request=httpx.Request("GET", url),
        )

    async def _fake_post(self, url, json=None, **kwargs):
        model_reply = {
            "findings": [
                {
                    "topic": "competitor",
                    "finding": "BeanBox prices EU office coffee boxes at EUR 180/month.",
                    "source_index": 0,
                    "supporting_excerpt": "BeanBox sells wholesale coffee boxes to EU offices at EUR 180 per month.",
                    "evidence_quality": "high",
                    "claim_type": "observed",
                }
            ]
        }
        return httpx.Response(
            status_code=200,
            json={"message": {"content": __import__("json").dumps(model_reply)}},
            request=httpx.Request("POST", url),
        )

    monkeypatch.setattr(httpx.AsyncClient, "get", _fake_get)
    monkeypatch.setattr(httpx.AsyncClient, "post", _fake_post)

    run_resp = client.post(
        "/api/research/run",
        json={
            "business_id": biz["id"],
            "competitor_urls": ["https://competitor.example.com/pricing"],
            "rss_urls": [],
            "additional_urls": [],
            "focus_topics": ["market", "competitor"],
        },
    )
    assert run_resp.status_code == 201
    body = run_resp.json()
    assert body["run"]["status"] == "completed"
    assert body["warnings"] == []
    assert len(body["findings"]) == 1
    assert body["findings"][0]["source_url"] == "https://competitor.example.com/pricing"

    get_resp = client.get(f"/api/research/{biz['id']}")
    assert get_resp.status_code == 200
    listed = get_resp.json()
    assert len(listed["findings"]) == 1
    assert listed["latest_run"]["status"] == "completed"

    db_rows = list(db_session.scalars(select(MarketResearch)).all())
    assert len(db_rows) == 1
    audit_actions = [row.action for row in db_session.scalars(select(AuditLog)).all()]
    assert "research.completed" in audit_actions


def test_research_run_rejects_ssrf_url_and_handles_ollama_unavailable(client, db_session, monkeypatch) -> None:
    """Private URLs return 422; unreachable Ollama returns 503 and logs failed AgentRun."""
    biz = _create_sample_business(client)

    ssrf_resp = client.post(
        "/api/research/run",
        json={
            "business_id": biz["id"],
            "competitor_urls": ["http://127.0.0.1:9000/secret"],
        },
    )
    assert ssrf_resp.status_code == 422

    async def _fail_ollama(self, url, **kwargs):
        raise httpx.ConnectError("Ollama offline")

    monkeypatch.setattr(httpx.AsyncClient, "post", _fail_ollama)

    offline_resp = client.post(
        "/api/research/run",
        json={
            "business_id": biz["id"],
            "founder_notes": "Evaluating B2B subscription coffee demand in Paris.",
        },
    )
    assert offline_resp.status_code == 503

    runs = list(db_session.scalars(select(AgentRun)).all())
    assert len(runs) == 1
    assert runs[0].status == "failed"
    assert runs[0].error_message is not None


def test_research_without_sources_returns_actionable_error_without_failed_run(client, db_session) -> None:
    """Empty research input should be rejected before creating a failed agent run."""
    biz = _create_sample_business(client)

    response = client.post(
        "/api/research/run",
        json={"business_id": biz["id"], "focus_topics": ["market"]},
    )

    assert response.status_code == 422
    assert "Add at least one public URL, RSS feed, or founder note" in response.json()["detail"]
    assert list(db_session.scalars(select(AgentRun)).all()) == []
