"""Health check and AI service unavailable handling tests."""

import httpx


def test_health_reports_database_ok_when_ollama_unavailable(client, monkeypatch) -> None:
    """API should stay healthy on DB and gracefully report Ollama as unavailable."""

    async def _raise_connect_error(*args, **kwargs):
        raise httpx.ConnectError("Connection refused")

    monkeypatch.setattr(httpx.AsyncClient, "get", _raise_connect_error)

    response = client.get("/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["database"]["status"] == "healthy"
    assert body["ollama"]["status"] == "unavailable"


def test_health_reports_ollama_healthy_when_reachable(client, monkeypatch) -> None:
    """API should report Ollama healthy when /api/tags returns 200."""

    class _FakeResponse:
        status_code = 200

        @staticmethod
        def json():
            return {"models": [{"name": "qwen2.5:7b-instruct"}]}

    async def _fake_get(*args, **kwargs):
        return _FakeResponse()

    monkeypatch.setattr(httpx.AsyncClient, "get", _fake_get)

    response = client.get("/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["ollama"]["status"] == "healthy"
    assert "1 local model" in body["ollama"]["detail"]
