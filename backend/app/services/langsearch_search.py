"""LangSearch discovery for public market, competitor, and trend sources."""

from dataclasses import dataclass
from datetime import datetime
from typing import Any

import httpx

from app.core.config import Settings
from app.models.entities import Business
from app.security.url_safety import UnsafeURLError, validate_public_http_url


_SEARCH_URL = "https://api.langsearch.com/v1/web-search"
_RESULTS_PER_QUERY = 5


class LangSearchError(RuntimeError):
    """Raised when automatic public-web discovery cannot complete."""


@dataclass(frozen=True)
class MarketSearchDiscovery:
    """Safe public URLs found for each market-research topic."""

    queries: list[str]
    urls_by_topic: dict[str, list[str]]


def build_market_queries(business: Business) -> dict[str, str]:
    """Build focused search queries from a business profile without fabricating terms."""
    year = datetime.now().year
    industry = business.industry.strip()
    location = business.location.strip()
    target_market = business.target_market.strip()
    return {
        "market": f"{industry} market outlook growth trends {location} {year}",
        "competitor": f"{industry} competitors pricing product launches {location}",
        "trend": f"{target_market} customer needs buying trends {industry} {year}",
    }


async def discover_market_sources(
    business: Business,
    settings: Settings,
) -> MarketSearchDiscovery:
    """Search LangSearch and return public HTTP(S) result URLs for safe fetching."""
    api_key = settings.langsearch_api_key.strip()
    if not api_key:
        raise LangSearchError(
            "Automatic web research needs a LangSearch API key. Set LANGSEARCH_API_KEY in backend/.env and restart the backend."
        )

    queries = build_market_queries(business)
    urls_by_topic = {topic: [] for topic in queries}
    seen_urls: set[str] = set()
    try:
        async with httpx.AsyncClient(timeout=settings.research_fetch_timeout_seconds) as client:
            for topic, query in queries.items():
                response = await client.post(
                    _SEARCH_URL,
                    headers={
                        "Authorization": f"Bearer {api_key}",
                        "Content-Type": "application/json",
                    },
                    json={
                        "query": query,
                        "count": _RESULTS_PER_QUERY,
                        "freshness": "noLimit",
                    },
                )
                if response.status_code != 200:
                    raise LangSearchError(
                        f"LangSearch returned HTTP {response.status_code}. Check the API key and account allowance."
                    )
                try:
                    payload: Any = response.json()
                except ValueError as exc:
                    raise LangSearchError("LangSearch returned invalid JSON.") from exc
                data = payload.get("data") if isinstance(payload, dict) else None
                web_pages = data.get("webPages") if isinstance(data, dict) else None
                if not isinstance(web_pages, dict):
                    raise LangSearchError("LangSearch returned an invalid web results object.")
                results = web_pages.get("value", [])
                if not isinstance(results, list):
                    raise LangSearchError("LangSearch returned an invalid results list.")
                for result in results[:_RESULTS_PER_QUERY]:
                    if not isinstance(result, dict):
                        continue
                    raw_url = result.get("url")
                    if not isinstance(raw_url, str) or not raw_url.strip():
                        continue
                    try:
                        safe_url = validate_public_http_url(raw_url.strip(), resolve_dns=False)
                    except UnsafeURLError:
                        continue
                    if safe_url in seen_urls:
                        continue
                    seen_urls.add(safe_url)
                    urls_by_topic[topic].append(safe_url)
    except httpx.HTTPError as exc:
        raise LangSearchError(f"LangSearch request failed: {type(exc).__name__}.") from exc

    return MarketSearchDiscovery(
        queries=list(queries.values()),
        urls_by_topic=urls_by_topic,
    )
