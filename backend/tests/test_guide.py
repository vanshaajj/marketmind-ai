"""Tests for the local AI workspace guide."""

import pytest

from app.services.ollama_client import OllamaUnavailableError


def test_guide_chat_uses_local_ai_with_bounded_context(client, monkeypatch) -> None:
    captured: dict = {}

    async def generate_json(self, **kwargs):
        captured.update(kwargs)
        return {"answer": "Save a business profile in Command center to begin."}

    monkeypatch.setattr("app.api.routes.guide.OllamaClient.generate_json", generate_json)

    response = client.post(
        "/api/guide/chat",
        json={
            "message": "How do I get started?",
            "history": [{"role": "user", "content": "What is this workspace?"}],
        },
    )

    assert response.status_code == 200
    assert response.json() == {"answer": "Save a business profile in Command center to begin."}
    assert captured["temperature"] == 0.2
    assert "workspace-guide-chat" in captured["user_prompt"]
    assert "How do I get started?" in captured["user_prompt"]


def test_guide_chat_rejects_blank_messages(client, monkeypatch) -> None:
    async def fail_if_called(self, **kwargs):
        pytest.fail("Blank questions must not be sent to Ollama.")

    monkeypatch.setattr("app.api.routes.guide.OllamaClient.generate_json", fail_if_called)

    response = client.post("/api/guide/chat", json={"message": "   "})

    assert response.status_code == 422
    assert response.json()["detail"] == "Message must contain non-whitespace text."


def test_guide_chat_reports_local_ai_unavailable(client, monkeypatch) -> None:
    async def unavailable(self, **kwargs):
        raise OllamaUnavailableError("connection refused")

    monkeypatch.setattr("app.api.routes.guide.OllamaClient.generate_json", unavailable)

    response = client.post("/api/guide/chat", json={"message": "How do approvals work?"})

    assert response.status_code == 503
    assert "local AI guide is unavailable" in response.json()["detail"]
