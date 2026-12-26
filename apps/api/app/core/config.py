from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "HelixHub API"
    app_env: str = "development"
    log_level: str = "INFO"
    cors_origins: str = "http://localhost:3000"
    rate_limit_per_minute: int = 120
    max_request_bytes: int = 12_000_000
    request_timeout_seconds: float = 60.0

    # Comma-separated SHA-256|scope scope|tenant entries. Raw keys are never stored.
    helix_api_key_hashes: str | None = None

    # Optional upload API key protecting object-storage writes
    helix_upload_api_key: str | None = None

    # Async PostgreSQL (SQLAlchemy 2.0 + AsyncPG)
    database_url: str = "postgresql+asyncpg://helixhub:helixhub@localhost:5432/helixhub"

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
    helix_run_in_process_worker: bool = True

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    @property
    def allowed_origins(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


settings = Settings()
