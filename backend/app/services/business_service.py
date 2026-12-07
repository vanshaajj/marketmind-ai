"""Business onboarding and retrieval service with audit logging."""

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.models.entities import AuditLog, Business, Product
from app.schemas.business import BusinessCreate
from app.security.url_safety import UnsafeURLError, validate_public_http_url


def create_business_profile(db: Session, payload: BusinessCreate) -> Business:
    """Persist a founder business profile, its products, and an audit log entry."""
    safe_website_url = None
    if payload.website_url:
        safe_website_url = validate_public_http_url(payload.website_url, resolve_dns=False)

    business = Business(
        name=payload.name.strip(),
        description=payload.description.strip(),
        industry=payload.industry.strip(),
        location=payload.location.strip(),
        target_market=payload.target_market.strip(),
        customer_type=payload.customer_type,
        monthly_budget=payload.monthly_budget,
        currency=payload.currency.upper(),
        business_objective=payload.business_objective.strip(),
        website_url=safe_website_url,
    )
    db.add(business)
    db.flush()

    for product_in in payload.products:
        db.add(
            Product(
                business_id=business.id,
                name=product_in.name.strip(),
                description=product_in.description.strip(),
                price_point=product_in.price_point,
                value_proposition=product_in.value_proposition.strip() if product_in.value_proposition else None,
            )
        )

    db.add(
        AuditLog(
            business_id=business.id,
            actor="founder",
            action="business.created",
            entity_type="business",
            entity_id=business.id,
            details={
                "name": business.name,
                "industry": business.industry,
                "monthly_budget": str(business.monthly_budget),
                "currency": business.currency,
            },
        )
    )

    db.commit()
    return get_business_by_id(db, business.id)  # type: ignore[return-value]


def list_businesses(db: Session, limit: int = 50) -> list[Business]:
    """Return recently created business profiles."""
    stmt = (
        select(Business)
        .options(selectinload(Business.products))
        .order_by(Business.created_at.desc())
        .limit(limit)
    )
    return list(db.scalars(stmt).all())


def get_business_by_id(db: Session, business_id: str) -> Business | None:
    """Fetch a single business profile by ID."""
    stmt = select(Business).options(selectinload(Business.products)).where(Business.id == business_id)
    return db.scalar(stmt)


__all__ = [
    "UnsafeURLError",
    "create_business_profile",
    "get_business_by_id",
    "list_businesses",
]
