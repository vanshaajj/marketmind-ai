"""Local Ollama HTTP client with structured JSON output and graceful error handling."""

import json
import re
from typing import Any, Optional

import httpx

from app.core.config import Settings


class OllamaUnavailableError(RuntimeError):
    """Raised when the local Ollama service cannot be reached or fails inference."""


def _extract_json_object(raw_text: str) -> dict[str, Any]:
    """Parse JSON object from model text, tolerating accidental markdown code fences."""
    cleaned = raw_text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    try:
        parsed = json.loads(cleaned)
    except json.JSONDecodeError:
        match = re.search(r"\{.*\}", cleaned, flags=re.DOTALL)
        if not match:
            raise OllamaUnavailableError("Local AI model returned non-JSON output.")
        try:
            parsed = json.loads(match.group(0))
        except json.JSONDecodeError as exc:
            raise OllamaUnavailableError("Local AI model returned malformed JSON.") from exc

    if not isinstance(parsed, dict):
        raise OllamaUnavailableError("Expected a JSON object from the local AI model.")
    return parsed


class OllamaClient:
    """Thin async client for local Ollama inference without paid APIs."""

    def __init__(self, settings: Settings) -> None:
        self.base_url = settings.ollama_base_url.rstrip("/")
        self.default_model = settings.ollama_main_model
        self.timeout_seconds = settings.ollama_timeout_seconds

    async def generate_json(
        self,
        *,
        system_prompt: str,
        user_prompt: str,
        model: Optional[str] = None,
        temperature: float = 0.2,
        response_schema: Optional[dict[str, Any]] = None,
    ) -> dict[str, Any]:
        """Call Ollama /api/chat expecting a JSON object response."""
        target_model = model or self.default_model
        payload = {
            "model": target_model,
            "stream": False,
            "format": response_schema if response_schema is not None else "json",
            "options": {"temperature": temperature},
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
        }

        url = f"{self.base_url}/api/chat"
        try:
            async with httpx.AsyncClient(timeout=self.timeout_seconds) as client:
                response = await client.post(url, json=payload)
        except httpx.HTTPError as exc:
            raise OllamaUnavailableError(
                f"Local Ollama service unavailable at {self.base_url}: {type(exc).__name__}"
            ) from exc

        if response.status_code != 200:
            detail = response.text[:300]
            raise OllamaUnavailableError(
                f"Ollama returned HTTP {response.status_code} for model '{target_model}': {detail}"
            )

        body = response.json()
        content = body.get("message", {}).get("content", "")
        if not content:
            raise OllamaUnavailableError("Ollama returned an empty response.")

        return _extract_json_object(content)
