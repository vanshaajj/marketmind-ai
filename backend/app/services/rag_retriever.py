"""Lightweight deterministic RAG chunker and TF-IDF retriever (no vector DB required)."""

from dataclasses import dataclass
from datetime import datetime
import math
import re
from typing import Optional


_TOKEN_RE = re.compile(r"[a-z0-9]{2,}")
_STOPWORDS = {
    "the",
    "and",
    "for",
    "with",
    "that",
    "this",
    "from",
    "are",
    "was",
    "were",
    "have",
    "has",
    "had",
    "into",
    "about",
    "your",
    "their",
    "they",
    "will",
    "can",
    "not",
    "but",
    "all",
    "more",
    "than",
    "what",
    "when",
    "where",
    "which",
    "while",
}


@dataclass(frozen=True)
class SourceDocument:
    """Normalized retrieved web page, RSS item, or founder-supplied excerpt."""

    source_title: str
    source_url: str
    text: str
    retrieved_at: datetime
    published_at: Optional[datetime] = None
    source_kind: str = "web"


@dataclass(frozen=True)
class RetrievedPassage:
    """Chunked passage scored against the research query."""

    source_title: str
    source_url: str
    excerpt: str
    retrieved_at: datetime
    published_at: Optional[datetime]
    score: float
    source_kind: str


def _tokenize(text: str) -> list[str]:
    return [tok for tok in _TOKEN_RE.findall(text.lower()) if tok not in _STOPWORDS]


def chunk_text(text: str, chunk_words: int = 120, overlap_words: int = 25) -> list[str]:
    """Split text into overlapping word windows for grounded passage retrieval."""
    words = text.split()
    if not words:
        return []
    if len(words) <= chunk_words:
        return [" ".join(words)]

    step = max(1, chunk_words - overlap_words)
    chunks: list[str] = []
    for start in range(0, len(words), step):
        window = words[start : start + chunk_words]
        if window:
            chunks.append(" ".join(window))
        if start + chunk_words >= len(words):
            break
    return chunks


def retrieve_relevant_passages(
    documents: list[SourceDocument],
    query: str,
    top_k: int = 10,
) -> list[RetrievedPassage]:
    """Rank document chunks using TF-IDF cosine-like weighting without external vector infra."""
    raw_chunks: list[tuple[SourceDocument, str, list[str]]] = []
    for doc in documents:
        for chunk in chunk_text(doc.text):
            tokens = _tokenize(chunk)
            if tokens:
                raw_chunks.append((doc, chunk, tokens))

    if not raw_chunks:
        return []

    doc_freq: dict[str, int] = {}
    for _, _, tokens in raw_chunks:
        for tok in set(tokens):
            doc_freq[tok] = doc_freq.get(tok, 0) + 1

    total_chunks = len(raw_chunks)
    query_tokens = _tokenize(query)
    if not query_tokens:
        query_tokens = list(doc_freq.keys())[:10]

    scored: list[RetrievedPassage] = []
    for idx, (doc, chunk, tokens) in enumerate(raw_chunks):
        tf: dict[str, int] = {}
        for tok in tokens:
            tf[tok] = tf.get(tok, 0) + 1

        norm_len = math.sqrt(len(tokens)) or 1.0
        score = 0.0
        for q_tok in query_tokens:
            if q_tok in tf:
                idf = math.log((1 + total_chunks) / (1 + doc_freq.get(q_tok, 0))) + 1.0
                score += (tf[q_tok] * idf) / norm_len

        # Slight deterministic tie-breaker favoring earlier chunks when scores tie at 0
        tie_breaker = 1e-4 / (idx + 1)
        scored.append(
            RetrievedPassage(
                source_title=doc.source_title,
                source_url=doc.source_url,
                excerpt=chunk,
                retrieved_at=doc.retrieved_at,
                published_at=doc.published_at,
                score=round(score + tie_breaker, 6),
                source_kind=doc.source_kind,
            )
        )

    scored.sort(key=lambda item: item.score, reverse=True)
    return scored[:top_k]
