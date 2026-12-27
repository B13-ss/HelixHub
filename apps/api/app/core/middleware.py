import asyncio
import time
from collections import defaultdict, deque
from fastapi import Request
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware
from app.core.config import settings


class RateLimitMiddleware(BaseHTTPMiddleware):
    """In-process sliding-window rate limiter emitting standard X-RateLimit-* headers."""

    def __init__(self, app, requests_per_minute: int = 120):
        super().__init__(app)
        self.limit = max(1, requests_per_minute)
        self.window = 60.0
        self._hits: dict[str, deque[float]] = defaultdict(deque)

    async def dispatch(self, request: Request, call_next):
        if request.url.path.startswith("/api/v1/"):
            content_length = request.headers.get("content-length")
            if content_length:
                try:
                    parsed_len = int(content_length)
                except ValueError:
                    return JSONResponse(status_code=400, content={"detail": "Invalid Content-Length header."})
                if parsed_len > settings.max_request_bytes:
                    return JSONResponse(status_code=413, content={"detail": "Request body exceeds configured size limit."})
        client_ip = request.client.host if request.client else "unknown"
        now = time.time()
        cutoff = now - self.window
        if len(self._hits) > 10_000:
            stale = [ip for ip, dq in self._hits.items() if not dq or dq[-1] < cutoff]
            for ip in stale:
                del self._hits[ip]
        bucket = self._hits[client_ip]
        while bucket and bucket[0] < cutoff:
            bucket.popleft()

        if len(bucket) >= self.limit:
            reset_at = int(bucket[0] + self.window)
            return JSONResponse(
                status_code=429,
                content={"detail": "Rate limit exceeded. Please retry shortly."},
                headers={
                    "X-RateLimit-Limit": str(self.limit),
                    "X-RateLimit-Remaining": "0",
                    "X-RateLimit-Reset": str(reset_at),
                },
            )

        bucket.append(now)
        remaining = max(0, self.limit - len(bucket))
        reset_at = int(now + self.window)
        try:
            response = await asyncio.wait_for(call_next(request), timeout=settings.request_timeout_seconds)
        except asyncio.TimeoutError:
            return JSONResponse(status_code=504, content={"detail": "Request timed out."})
        response.headers["X-RateLimit-Limit"] = str(self.limit)
        response.headers["X-RateLimit-Remaining"] = str(remaining)
        response.headers["X-RateLimit-Reset"] = str(reset_at)
        return response
