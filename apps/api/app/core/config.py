from urllib.parse import urlsplit

from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "HelixHub API"
    app_env: str = "development"
    log_level: str = "INFO"
    cors_origins: str = "http://localhost:3000"
    rate_limit_per_minute: int = 120
    max_request_bytes: int = 12_000_000
    max_msa_upload_bytes: int = 25_000_000
    request_timeout_seconds: float = 60.0

    # Comma-separated SHA-256|scope scope|tenant entries. Raw keys are never stored.
    helix_api_key_hashes: str | None = None

    # Optional upload API key protecting object-storage writes
    helix_upload_api_key: str | None = None

    # Async PostgreSQL (SQLAlchemy 2.0 + AsyncPG)
    database_url: str = "postgresql+asyncpg://helixhub:helixhub@localhost:5432/helixhub"

    @field_validator("database_url", mode="before")
    @classmethod
    def normalize_database_url(cls, value: str) -> str:
        """Normalize Render's postgres:// URL for SQLAlchemy's asyncpg driver."""
        if not isinstance(value, str) or not value.strip():
            raise ValueError("DATABASE_URL must be a non-empty PostgreSQL URL")
        url = value.strip()
        if url.startswith("postgres://"):
            url = "postgresql+asyncpg://" + url[len("postgres://"): ]
        elif url.startswith("postgresql://"):
            url = "postgresql+asyncpg://" + url[len("postgresql://"): ]
        if not url.startswith(("postgresql+asyncpg://", "sqlite+aiosqlite://")):
            raise ValueError("DATABASE_URL must use PostgreSQL/asyncpg or SQLite/aiosqlite")
        parsed = urlsplit(url)
        if parsed.scheme.startswith("postgresql") and (
            not parsed.hostname or not parsed.path.strip("/")
        ):
            raise ValueError("DATABASE_URL must include a valid hostname and database name")
        return url

    @model_validator(mode="after")
    def require_database_in_production(self):
        parsed = urlsplit(self.database_url)
        host = parsed.hostname
        is_loopback = host == "localhost"

        if host:
            import ipaddress
            try:
                is_loopback = is_loopback or ipaddress.ip_address(host).is_loopback
            except ValueError:
                pass

        if self.app_env.lower() == "production":
            if is_loopback:
                raise ValueError(
                    "Production DATABASE_URL points to a loopback address; "
                    "set Render's internal PostgreSQL URL"
                )
            if "*" in self.allowed_origins:
                raise ValueError(
                    "Production CORS_ORIGINS cannot include wildcard '*' when allow_credentials=True."
                )
            if self.s3_access_key == "minioadmin" or self.s3_secret_key == "minioadmin":
                raise ValueError(
                    "Production S3 credentials must not use default minioadmin values."
                )
        return self

    # S3 / MinIO / Cloudflare R2 object storage
    s3_endpoint_url: str | None = "http://localhost:9000"
    s3_access_key: str = "minioadmin"
    s3_secret_key: str = "minioadmin"
    s3_bucket: str = "helixhub-artifacts"
    s3_region: str = "us-east-1"
    s3_presign_ttl_seconds: int = 3600

    # Optional real local ESM-2 adapter
    helix_enable_local_esm: bool = False
    helix_esm_model_id: str = "facebook/esm2_t6_8M_UR50D"
    helix_enable_local_esmc: bool = False
    helix_esm_model_revision: str | None = None
    helix_run_in_process_worker: bool = False
    training_artifact_dir: str = "data/training-artifacts"
    training_artifact_backend: str = "local"


    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    @property
    def allowed_origins(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


settings = Settings()
