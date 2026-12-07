"""Business onboarding and profile endpoints."""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.schemas.business import BusinessCreate, BusinessResponse
from app.services.business_service import (
    UnsafeURLError,
    create_business_profile,
    get_business_by_id,
    list_businesses,
)

router = APIRouter(prefix="/api/businesses", tags=["businesses"])


@router.post("", response_model=BusinessResponse, status_code=status.HTTP_201_CREATED)
def create_business(payload: BusinessCreate, db: Session = Depends(get_db)) -> BusinessResponse:
    """Save a founder business profile and optional products."""
    try:
        business = create_business_profile(db, payload)
    except UnsafeURLError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return BusinessResponse.model_validate(business)


@router.get("", response_model=list[BusinessResponse])
def get_businesses(db: Session = Depends(get_db)) -> list[BusinessResponse]:
    """List saved business profiles."""
    return [BusinessResponse.model_validate(item) for item in list_businesses(db)]


@router.get("/{business_id}", response_model=BusinessResponse)
def get_business(business_id: str, db: Session = Depends(get_db)) -> BusinessResponse:
    """Retrieve a single business profile by ID."""
    business = get_business_by_id(db, business_id)
    if business is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Business profile not found.")
    return BusinessResponse.model_validate(business)
