#!/usr/bin/env python3
"""Generate a one-time API key and its SHA-256 config entry."""
import argparse
import hashlib
import secrets
import re

p = argparse.ArgumentParser(description=__doc__)
p.add_argument("--tenant", required=True, help="Tenant identifier")
p.add_argument("--scopes", default="read submit upload", help="Space-separated scopes")
a = p.parse_args()
allowed = {"read", "submit", "upload"}
scopes = sorted(set(a.scopes.split()))
if not re.fullmatch(r"[A-Za-z0-9._:-]{1,128}", a.tenant):
    p.error("tenant must be 1..128 characters using letters, digits, dot, underscore, colon or hyphen")
if not scopes or not set(scopes) <= allowed:
    p.error("scopes must be selected from: read submit upload")
key = secrets.token_urlsafe(32)
digest = hashlib.sha256(key.encode()).hexdigest()
print("Store this API key securely; it will not be shown again:")
print(key)
print("Set HELIX_API_KEY_HASHES to this value in Render:")
print(f"{digest}|{' '.join(scopes)}|{a.tenant}")
