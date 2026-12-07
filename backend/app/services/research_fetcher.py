"""SSRF-safe HTTP and RSS/Atom fetcher for untrusted public research sources."""

from dataclasses import dataclass
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
import re
from typing import Optional
from urllib.parse import urljoin
import xml.etree.ElementTree as ET

from bs4 import BeautifulSoup
import httpx

from app.core.config import Settings
from app.security.prompt_guard import sanitize_untrusted_text
from app.security.url_safety import UnsafeURLError, validate_public_http_url
from app.services.rag_retriever import SourceDocument


_MAX_REDIRECTS = 3
_USER_AGENT = "MARKETMIND-AI-ResearchBot/0.1 (Local-First Founder Research)"


@dataclass(frozen=True)
class FetchWarning:
    """Non-fatal fetch warning surfaced for transparency in agent run logs."""

    url: str
    reason: str


def _parse_datetime(raw_value: Optional[str]) -> Optional[datetime]:
    if not raw_value:
        return None
    cleaned = raw_value.strip()
    if not cleaned:
        return None
    try:
        dt = datetime.fromisoformat(cleaned.replace("Z", "+00:00"))
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except ValueError:
        pass
    try:
        dt = parsedate_to_datetime(cleaned)
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except (TypeError, ValueError):
        return None


def _extract_html_document(url: str, html_text: str, retrieved_at: datetime) -> SourceDocument:
    soup = BeautifulSoup(html_text, "html.parser")
    title = url
    if soup.title and soup.title.string:
        title = sanitize_untrusted_text(soup.title.string, max_chars=300) or url

    published_at = None
    for meta_attr in [
        {"property": "article:published_time"},
        {"name": "pubdate"},
        {"name": "publish_date"},
        {"name": "date"},
    ]:
        tag = soup.find("meta", attrs=meta_attr)
        if tag and tag.get("content"):
            published_at = _parse_datetime(str(tag.get("content")))
            if published_at:
                break

    if not published_at:
        time_tag = soup.find("time")
        if time_tag and time_tag.get("datetime"):
            published_at = _parse_datetime(str(time_tag.get("datetime")))

    for noisy in soup(["script", "style", "noscript", "svg", "iframe"]):
        noisy.decompose()

    visible_text = re.sub(r"\s+", " ", soup.get_text(" ", strip=True))
    cleaned_text = sanitize_untrusted_text(visible_text, max_chars=16000)

    return SourceDocument(
        source_title=title,
        source_url=url,
        text=cleaned_text,
        retrieved_at=retrieved_at,
        published_at=published_at,
        source_kind="web",
    )


def _strip_xml_ns(tag: str) -> str:
    return tag.split("}", 1)[-1].lower()


def _extract_rss_documents(feed_url: str, xml_text: str, retrieved_at: datetime, max_items: int = 8) -> list[SourceDocument]:
    docs: list[SourceDocument] = []
    try:
        root = ET.fromstring(xml_text)
    except ET.ParseError:
        return docs

    items = [elem for elem in root.iter() if _strip_xml_ns(elem.tag) in {"item", "entry"}]
    for item in items[:max_items]:
        title = ""
        link = ""
        summary = ""
        pub_raw = ""

        for child in item:
            name = _strip_xml_ns(child.tag)
            text_val = (child.text or "").strip()
            if name == "title" and text_val:
                title = text_val
            elif name == "link":
                href = (child.attrib.get("href") or "").strip()
                link = href or text_val
            elif name in {"description", "summary", "content"} and text_val and not summary:
                summary = text_val
            elif name in {"pubdate", "published", "updated"} and text_val and not pub_raw:
                pub_raw = text_val

        resolved_link = urljoin(feed_url, link) if link else feed_url
        try:
            safe_link = validate_public_http_url(resolved_link, resolve_dns=False)
        except UnsafeURLError:
            safe_link = feed_url

        plain_summary = BeautifulSoup(summary, "html.parser").get_text(" ", strip=True)
        combined = sanitize_untrusted_text(f"{title}. {plain_summary}", max_chars=6000)
        if combined:
            docs.append(
                SourceDocument(
                    source_title=sanitize_untrusted_text(title or feed_url, max_chars=300),
                    source_url=safe_link,
                    text=combined,
                    retrieved_at=retrieved_at,
                    published_at=_parse_datetime(pub_raw),
                    source_kind="rss",
                )
            )
    return docs


async def fetch_url_safely(
    raw_url: str,
    settings: Settings,
    *,
    is_rss: bool = False,
    resolve_dns: bool = True,
) -> list[SourceDocument]:
    """Fetch a public HTTP/HTTPS URL or RSS feed with SSRF and redirect validation."""
    current_url = validate_public_http_url(raw_url, resolve_dns=resolve_dns)
    headers = {"User-Agent": _USER_AGENT, "Accept": "text/html,application/xhtml+xml,application/xml,text/plain;q=0.9"}

    async with httpx.AsyncClient(
        timeout=settings.research_fetch_timeout_seconds,
        follow_redirects=False,
        headers=headers,
    ) as client:
        response: Optional[httpx.Response] = None
        for _ in range(_MAX_REDIRECTS + 1):
            response = await client.get(current_url)
            if response.status_code in {301, 302, 303, 307, 308}:
                location = response.headers.get("location")
                if not location:
                    raise UnsafeURLError("Redirect response missing Location header.")
                next_url = urljoin(current_url, location)
                current_url = validate_public_http_url(next_url, resolve_dns=resolve_dns)
                continue
            break

        if response is None:
            raise RuntimeError("No HTTP response received.")
        if response.status_code in {301, 302, 303, 307, 308}:
            raise UnsafeURLError("Exceeded maximum safe redirect hops.")
        response.raise_for_status()

        raw_bytes = response.content[: settings.research_max_fetch_bytes]
        decoded = raw_bytes.decode(response.encoding or "utf-8", errors="replace")
        retrieved_at = datetime.now(timezone.utc)
        content_type = response.headers.get("content-type", "").lower()

        if is_rss or "xml" in content_type or decoded.lstrip().startswith(("<?xml", "<rss", "<feed")):
            rss_docs = _extract_rss_documents(current_url, decoded, retrieved_at)
            if rss_docs:
                return rss_docs

        if "text/plain" in content_type:
            cleaned = sanitize_untrusted_text(decoded, max_chars=16000)
            return [
                SourceDocument(
                    source_title=current_url,
                    source_url=current_url,
                    text=cleaned,
                    retrieved_at=retrieved_at,
                    source_kind="web",
                )
            ]

        return [_extract_html_document(current_url, decoded, retrieved_at)]


async def collect_research_sources(
    *,
    urls: list[tuple[str, bool]],
    founder_notes: Optional[str],
    settings: Settings,
    resolve_dns: bool = True,
) -> tuple[list[SourceDocument], list[FetchWarning]]:
    """Collect normalized documents from URLs, RSS feeds, and founder notes."""
    documents: list[SourceDocument] = []
    warnings: list[FetchWarning] = []

    if founder_notes and founder_notes.strip():
        documents.append(
            SourceDocument(
                source_title="Founder Submitted Context",
                source_url="founder://submitted-notes",
                text=sanitize_untrusted_text(founder_notes, max_chars=16000),
                retrieved_at=datetime.now(timezone.utc),
                source_kind="founder_input",
            )
        )

    for url, is_rss in urls:
        try:
            fetched = await fetch_url_safely(url, settings, is_rss=is_rss, resolve_dns=resolve_dns)
            documents.extend([doc for doc in fetched if doc.text.strip()])
        except UnsafeURLError:
            raise
        except Exception as exc:  # noqa: BLE001
            warnings.append(FetchWarning(url=url, reason=f"{type(exc).__name__}: {str(exc)[:180]}"))

    return documents, warnings
