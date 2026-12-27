"""Scope MSA cache entries and object keys by tenant.

Revision ID: 0004_msa_tenant_isolation
Revises: 0003_job_retry_fields
"""
from alembic import op
import sqlalchemy as sa

revision = "0004_msa_tenant_isolation"
down_revision = "0003_job_retry_fields"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "msa_cache_entries",
        sa.Column("tenant_id", sa.String(length=128), nullable=False, server_default="public"),
    )
    op.create_index(
        "ix_msa_cache_entries_tenant_id", "msa_cache_entries", ["tenant_id"], unique=False
    )
    op.drop_constraint("uq_msa_sha_bundle", "msa_cache_entries", type_="unique")
    op.create_unique_constraint(
        "uq_msa_tenant_sha_bundle",
        "msa_cache_entries",
        ["tenant_id", "sequence_sha256", "database_bundle"],
    )


def downgrade() -> None:
    op.drop_constraint("uq_msa_tenant_sha_bundle", "msa_cache_entries", type_="unique")
    op.create_unique_constraint(
        "uq_msa_sha_bundle", "msa_cache_entries", ["sequence_sha256", "database_bundle"]
    )
    op.drop_index("ix_msa_cache_entries_tenant_id", table_name="msa_cache_entries")
    op.drop_column("msa_cache_entries", "tenant_id")
