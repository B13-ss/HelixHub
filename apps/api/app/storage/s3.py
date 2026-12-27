from __future__ import annotations

import logging
import hashlib
from pathlib import Path
from app.core.config import settings

logger = logging.getLogger(__name__)


class S3ArtifactStore:
    """Content-addressed S3/MinIO artifact store using boto3."""

    def __init__(
        self,
        bucket: str | None = None,
        endpoint_url: str | None = None,
        access_key: str | None = None,
        secret_key: str | None = None,
        region: str | None = None,
    ):
        self.bucket = bucket or settings.s3_bucket
        self.endpoint_url = endpoint_url if endpoint_url is not None else settings.s3_endpoint_url
        self.access_key = access_key or settings.s3_access_key
        self.secret_key = secret_key or settings.s3_secret_key
        self.region = region or settings.s3_region
        self._client = None

    def _get_client(self):
        if self._client is None:
            import boto3
            self._client = boto3.client(
                "s3",
                endpoint_url=self.endpoint_url,
                aws_access_key_id=self.access_key,
                aws_secret_access_key=self.secret_key,
                region_name=self.region,
            )
        return self._client

    @staticmethod
    def msa_key(database_bundle: str, sequence_sha256: str, fmt: str = "a3m", tenant_id: str = "public") -> str:
        safe_bundle = database_bundle.strip().replace("/", "_")
        tenant_namespace = hashlib.sha256(tenant_id.encode("utf-8")).hexdigest()[:24]
        return f"tenants/{tenant_namespace}/msa/{safe_bundle}/{sequence_sha256.lower()}.{fmt}"

    @staticmethod
    def tenant_prefix(tenant_id: str = "public") -> str:
        return hashlib.sha256(tenant_id.encode("utf-8")).hexdigest()[:24]

    @staticmethod
    def scoped_artifact_key(namespace: str, sequence_sha256: str, job_id: str, ext: str = "json", tenant_id: str = "public") -> str:
        safe_ns = namespace.strip().strip("/").replace("..", "_")
        prefix = S3ArtifactStore.tenant_prefix(tenant_id)
        return f"tenants/{prefix}/{safe_ns}/{sequence_sha256.lower()}/{job_id}.{ext}"

    @staticmethod
    def structure_key(sequence_sha256: str, fmt: str = "pdb", tenant_id: str = "public") -> str:
        prefix = S3ArtifactStore.tenant_prefix(tenant_id)
        return f"tenants/{prefix}/structures/{sequence_sha256.lower()}.{fmt}"

    def uri_for(self, key: str) -> str:
        return f"s3://{self.bucket}/{key}"

    def put_bytes(self, key: str, data: bytes, content_type: str = "application/octet-stream") -> str:
        client = self._get_client()
        client.put_object(
            Bucket=self.bucket,
            Key=key,
            Body=data,
            ContentType=content_type,
        )
        return self.uri_for(key)

    def presign_get(self, key: str, expires_in: int | None = None) -> str:
        client = self._get_client()
        return client.generate_presigned_url(
            "get_object",
            Params={"Bucket": self.bucket, "Key": key},
            ExpiresIn=expires_in or settings.s3_presign_ttl_seconds,
        )


def count_alignment_depth(content: bytes, fmt: str) -> int:
    """Count approximate sequence depth in an uploaded .a3m / .fasta / .sto file."""
    text = content.decode("utf-8", errors="ignore")
    if fmt in ("a3m", "fasta"):
        return sum(1 for line in text.splitlines() if line.startswith(">"))
    if fmt == "sto":
        ids = {
            line.split()[0]
            for line in text.splitlines()
            if line.strip() and not line.startswith("#") and line.strip() != "//"
        }
        return len(ids)
    return 0


artifact_store = S3ArtifactStore()
