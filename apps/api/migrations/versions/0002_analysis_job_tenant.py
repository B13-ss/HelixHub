"""Add tenant isolation metadata to analysis jobs.

Revision ID: 0002_analysis_job_tenant
Revises: 0001_initial
"""
from alembic import op
import sqlalchemy as sa

revision = "0002_analysis_job_tenant"
down_revision = "0001_initial"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("analysis_jobs", sa.Column("tenant_id", sa.String(length=128), nullable=False, server_default="public"))
    op.create_index("ix_analysis_jobs_tenant_id", "analysis_jobs", ["tenant_id"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_analysis_jobs_tenant_id", table_name="analysis_jobs")
    op.drop_column("analysis_jobs", "tenant_id")
