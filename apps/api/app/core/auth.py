from __future__ import annotations

import hashlib
import secrets
from dataclasses import dataclass
from fastapi import HTTPException, Request
from app.core.config import settings


@dataclass(frozen=True)
class ApiIdentity:
    tenant_id: str
    scopes: frozenset[str]


def _configured_keys() -> list[tuple[str, frozenset[str], str]]:
    """Read HASH|scope1 scope2|tenant entries; raw API keys are never stored."""
    entries = []
    for item in (settings.helix_api_key_hashes or "").split(","):
        parts = item.strip().split("|")
        if len(parts) != 3:
            continue
        digest, scopes, tenant = parts
        scope_set = frozenset(s.strip() for s in scopes.split() if s.strip())
        if (
            len(digest) == 64
            and all(ch in "0123456789abcdefABCDEF" for ch in digest)
            and scope_set
            and scope_set <= {"read", "submit", "upload"}
            and tenant.strip()
            and len(tenant) <= 128
        ):
            entries.append((digest.lower(), scope_set, tenant))
    return entries


def authenticate(request: Request) -> ApiIdentity | None:
    configured = _configured_keys()
    if not configured:
        return None
    supplied = request.headers.get("X-API-Key", "")
    supplied_digest = hashlib.sha256(supplied.encode("utf-8")).hexdigest()
    for expected, scopes, tenant in configured:
        if secrets.compare_digest(supplied_digest, expected):
            return ApiIdentity(tenant, scopes)
    raise HTTPException(status_code=401, detail="Invalid or missing API key")


def require_scope(scope: str):
    async def dependency(request: Request) -> ApiIdentity:
        identity = authenticate(request)
        if identity is None:
            if settings.app_env.lower() == "production":
                raise HTTPException(status_code=503, detail="API key authentication is required in production")
            return ApiIdentity("public", frozenset({"read", "submit", "upload"}))
        if scope not in identity.scopes:
            raise HTTPException(status_code=403, detail=f"API key lacks '{scope}' scope")
        request.state.api_identity = identity
        return identity
    return dependency
