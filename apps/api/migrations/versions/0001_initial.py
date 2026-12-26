"""Initial HelixHub v0.3.1 schema (analysis_jobs & msa_cache_entries).

Revision ID: 0001_initial
Revises:
Create Date: 2026-12-25
"""

from alembic import op
import sqlalchemy as sa

revision = "0001_initial"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "analysis_jobs",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column("job_type", sa.String(length=48), nullable=False, index=True),
        sa.Column("status", sa.String(length=24), nullable=False, index=True),
        sa.Column("model_id", sa.String(length=128), nullable=False),
        sa.Column("sequence_sha256", sa.String(length=64), nullable=False, index=True),
        sa.Column("sequence_length", sa.Integer(), nullable=False),
        sa.Column("request_payload", sa.JSON(), nullable=False),
        sa.Column("result_payload", sa.JSON(), nullable=True),
        sa.Column("biophysics_payload", sa.JSON(), nullable=True),
        sa.Column("provenance_payload", sa.JSON(), nullable=True),
        sa.Column("artifact_uri", sa.String(length=512), nullable=True),
        sa.Column("adapter_configured", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("message", sa.Text(), nullable=False, server_default=""),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )

    op.create_table(
        "msa_cache_entries",
        sa.Column("id", sa.String(length=64), primary_key=True),
        sa.Column("sequence_sha256", sa.String(length=64), nullable=False, index=True),
        sa.Column("database_bundle", sa.String(length=128), nullable=False, index=True),
        sa.Column("format", sa.String(length=16), nullable=False),
        sa.Column("depth", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("size_bytes", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("artifact_key", sa.String(length=512), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("sequence_sha256", "database_bundle", name="uq_msa_sha_bundle"),
    )


def downgrade() -> None:
    op.drop_table("msa_cache_entries")
    op.drop_table("analysis_jobs")
