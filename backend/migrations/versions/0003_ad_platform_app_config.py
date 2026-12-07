"""Store provider OAuth app credentials encrypted for local setup.

Revision ID: 0003_ad_platform_app_config
Revises: 0002_ad_platform_integrations
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0003_ad_platform_app_config"
down_revision: Union[str, None] = "0002_ad_platform_integrations"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, None] = None


def upgrade() -> None:
    op.create_table(
        "ad_platform_app_configs",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("provider", sa.String(length=32), nullable=False),
        sa.Column("client_id", sa.String(length=512), nullable=False),
        sa.Column("client_secret_encrypted", sa.Text(), nullable=False),
        sa.Column("developer_token_encrypted", sa.Text(), nullable=True),
        sa.Column("redirect_uri", sa.String(length=1024), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("provider"),
    )
    op.create_index(
        "ix_ad_platform_app_configs_provider",
        "ad_platform_app_configs",
        ["provider"],
    )


def downgrade() -> None:
    op.drop_index("ix_ad_platform_app_configs_provider", table_name="ad_platform_app_configs")
    op.drop_table("ad_platform_app_configs")
