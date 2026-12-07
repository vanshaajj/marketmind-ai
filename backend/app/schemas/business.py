"""Business profile and product Pydantic schemas."""

from datetime import datetime
from decimal import Decimal
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator


CustomerType = Literal["B2B", "B2C", "Both"]


class ProductCreate(BaseModel):
    """Optional product or service entered during business onboarding."""

    name: str = Field(..., min_length=1, max_length=255)
    description: str = Field(..., min_length=1, max_length=4000)
    price_point: Optional[Decimal] = Field(default=None, ge=0)
    value_proposition: Optional[str] = Field(default=None, max_length=2000)


class ProductResponse(BaseModel):
    """Persisted product representation."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    business_id: str
    name: str
    description: str
    price_point: Optional[Decimal]
    value_proposition: Optional[str]
    created_at: datetime


class BusinessCreate(BaseModel):
    """Input payload for POST /api/businesses."""

    name: str = Field(..., min_length=2, max_length=255)
    description: str = Field(..., min_length=10, max_length=5000)
    industry: str = Field(..., min_length=2, max_length=120)
    location: str = Field(..., min_length=2, max_length=160)
    target_market: str = Field(..., min_length=2, max_length=255)
    customer_type: CustomerType = "B2B"
    monthly_budget: Decimal = Field(..., gt=0, le=Decimal("100000000"))
    currency: str = Field(default="USD", min_length=3, max_length=8)
    business_objective: str = Field(..., min_length=5, max_length=2000)
    website_url: Optional[str] = Field(default=None, max_length=512)
    products: list[ProductCreate] = Field(default_factory=list, max_length=20)

    @field_validator("website_url")
    @classmethod
    def validate_website_url_format(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            return None
        if not (cleaned.startswith("http://") or cleaned.startswith("https://")):
            raise ValueError("website_url must start with http:// or https://")
        return cleaned


class BusinessResponse(BaseModel):
    """Persisted business profile returned by API."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    name: str
    description: str
    industry: str
    location: str
    target_market: str
    customer_type: str
    monthly_budget: Decimal
    currency: str
    business_objective: str
    website_url: Optional[str]
    created_at: datetime
    updated_at: datetime
    products: list[ProductResponse] = []
