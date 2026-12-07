"""Tests for structured Ollama response requests."""

import httpx
import pytest

from app.core.config import Settings
from app.services.ollama_client import OllamaClient


@pytest.mark.anyio
async def test_generate_json_sends_response_schema_to_ollama(monkeypatch) -> None:
    schema = {"type": "object", "properties": {"ok": {"type": "boolean"}}}
    request_payload: dict = {}

    class MockAsyncClient:
        def __init__(self, *, timeout):
            assert timeout == Settings().ollama_timeout_seconds

        async def __aenter__(self):
            return self

        async def __aexit__(self, *exc_info):
            assert len(exc_info) == 3
            return False

        async def post(self, url, *, json):
            request_payload.update(json)
            return httpx.Response(
                status_code=200,
                json={"message": {"content": '{"ok": true}'}},
                request=httpx.Request("POST", url),
            )

    monkeypatch.setattr("app.services.ollama_client.httpx.AsyncClient", MockAsyncClient)

    result = await OllamaClient(Settings()).generate_json(
        system_prompt="Return JSON.",
        user_prompt="Return ok true.",
        response_schema=schema,
    )

    assert result == {"ok": True}
    assert request_payload["format"] == schema
