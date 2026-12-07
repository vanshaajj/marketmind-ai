"""Business onboarding persistence and validation tests."""

from sqlalchemy import select

from app.models.entities import AuditLog


def test_create_and_fetch_business_profile(client, db_session) -> None:
    """Founder business profile, products, and audit log should persist cleanly."""
    payload = {
        "name": "NordicBean Roasters",
        "description": "Specialty sustainable coffee subscription for remote teams in Europe.",
        "industry": "Food & Beverage",
        "location": "Paris, France",
        "target_market": "Remote startups across EU",
        "customer_type": "B2B",
        "monthly_budget": 3500,
        "currency": "EUR",
        "business_objective": "Acquire 60 recurring office coffee subscriptions in 90 days.",
        "website_url": "https://example.com",
        "products": [
            {
                "name": "Office Roaster Box",
                "description": "Monthly 4kg single-origin beans delivery.",
                "price_point": 149.0,
                "value_proposition": "Zero plastic packaging, roasted to order.",
            }
        ],
    }

    create_resp = client.post("/api/businesses", json=payload)
    assert create_resp.status_code == 201
    created = create_resp.json()
    assert created["name"] == "NordicBean Roasters"
    assert created["currency"] == "EUR"
    assert len(created["products"]) == 1

    get_resp = client.get(f"/api/businesses/{created['id']}")
    assert get_resp.status_code == 200
    assert get_resp.json()["id"] == created["id"]

    logs = list(db_session.scalars(select(AuditLog)).all())
    assert len(logs) == 1
    assert logs[0].action == "business.created"


def test_reject_invalid_budget_and_private_website_url(client) -> None:
    """Negative budget and private/loopback URLs must be rejected."""
    bad_budget = {
        "name": "Bad Budget Co",
        "description": "Testing validation rules for negative budget.",
        "industry": "SaaS",
        "location": "Berlin",
        "target_market": "SMBs",
        "customer_type": "B2B",
        "monthly_budget": -100,
        "currency": "USD",
        "business_objective": "Grow qualified demos.",
    }
    assert client.post("/api/businesses", json=bad_budget).status_code == 422

    ssrf_url = {
        "name": "SSRF Test Co",
        "description": "Testing SSRF blocking on loopback website URL.",
        "industry": "SaaS",
        "location": "Berlin",
        "target_market": "SMBs",
        "customer_type": "B2B",
        "monthly_budget": 1000,
        "currency": "USD",
        "business_objective": "Grow qualified demos.",
        "website_url": "http://127.0.0.1:8080/admin",
    }
    assert client.post("/api/businesses", json=ssrf_url).status_code == 422
