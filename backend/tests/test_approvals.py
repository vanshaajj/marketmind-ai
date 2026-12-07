from app.models.entities import Approval, Business, Campaign


def _campaign_approval(db_session):
    business = Business(
        name="Approval Test Business",
        description="A business used to test campaign approvals.",
        industry="Software",
        location="Remote",
        target_market="Small businesses",
        customer_type="B2B",
        monthly_budget=1000,
        business_objective="Grow qualified signups",
    )
    db_session.add(business)
    db_session.flush()
    campaign = Campaign(
        business_id=business.id,
        name="Approval Test Campaign",
        channel="LinkedIn",
        asset_type="social_post",
        body_copy="Campaign draft body.",
    )
    db_session.add(campaign)
    db_session.flush()
    approval = Approval(
        business_id=business.id,
        entity_type="campaign",
        entity_id=campaign.id,
        title=campaign.name,
        recommendation="Review this draft.",
        reasoning="Test approval behavior.",
    )
    db_session.add(approval)
    db_session.commit()
    return business, campaign, approval


def test_rejecting_campaign_removes_draft_and_keeps_decision_history(client, db_session):
    business, campaign, approval = _campaign_approval(db_session)

    response = client.post(
        f"/api/approvals/{approval.id}",
        json={"decision": "rejected", "reviewer_note": "Needs revision."},
    )

    assert response.status_code == 200
    assert response.json()["decision"] == "rejected"
    assert db_session.get(Campaign, campaign.id) is None
    saved_approval = db_session.get(Approval, approval.id)
    assert saved_approval is not None
    assert saved_approval.reviewer_note == "Needs revision."
    assert client.get(f"/api/campaigns?business_id={business.id}").json() == []
    assert client.get("/api/approvals").json() == []


def test_approving_campaign_keeps_draft(client, db_session):
    _, campaign, approval = _campaign_approval(db_session)

    response = client.post(
        f"/api/approvals/{approval.id}",
        json={"decision": "approved", "reviewer_note": None},
    )

    assert response.status_code == 200
    assert response.json()["decision"] == "approved"
    saved_campaign = db_session.get(Campaign, campaign.id)
    assert saved_campaign is not None
    assert saved_campaign.status == "approved"


def test_campaign_list_hides_previously_rejected_drafts(client, db_session):
    business, campaign, approval = _campaign_approval(db_session)
    approval.decision = "rejected"
    db_session.commit()

    response = client.get(f"/api/campaigns?business_id={business.id}")

    assert response.status_code == 200
    assert response.json() == []
    assert db_session.get(Campaign, campaign.id) is not None
    assert client.get("/api/approvals").json() == []


def test_rejected_non_campaign_approval_is_hidden(client, db_session):
    _, _, approval = _campaign_approval(db_session)
    approval.entity_type = "strategy"
    approval.decision = "rejected"
    db_session.commit()

    assert client.get("/api/approvals").json() == []
