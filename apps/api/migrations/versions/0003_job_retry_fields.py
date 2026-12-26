"""Add persistent retry tracking fields to analysis_jobs.

Revision ID: 0003_job_retry_fields
Revises: 0002_analysis_job_tenant
"""
from alembic import op
import sqlalchemy as sa

revision = "0003_job_retry_fields"
down_revision = "0002_analysis_job_tenant"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("analysis_jobs", sa.Column("attempts", sa.Integer(), nullable=False, server_default="0"))
    op.add_column("analysis_jobs", sa.Column("max_retries", sa.Integer(), nullable=False, server_default="3"))
    op.add_column("analysis_jobs", sa.Column("next_retry_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("analysis_jobs", sa.Column("last_error", sa.Text(), nullable=True))
    op.create_index("ix_analysis_jobs_next_retry_at", "analysis_jobs", ["next_retry_at"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_analysis_jobs_next_retry_at", table_name="analysis_jobs")
    op.drop_column("analysis_jobs", "last_error")
    op.drop_column("analysis_jobs", "next_retry_at")
    op.drop_column("analysis_jobs", "max_retries")
    op.drop_column("analysis_jobs", "attempts")
