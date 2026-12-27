# Stage 1: build wheels & install dependencies
FROM python:3.12-slim AS builder
WORKDIR /build

RUN pip install --no-cache-dir --upgrade pip

COPY packages/helix-py /build/packages/helix-py
COPY apps/api /build/apps/api

RUN python -m venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH"
RUN pip install --no-cache-dir /build/packages/helix-py /build/apps/api

# Stage 2: lean non-root runtime
FROM python:3.12-slim AS runtime
WORKDIR /app

RUN groupadd --system helix && useradd --system --gid helix helix
COPY --from=builder /opt/venv /opt/venv
COPY apps/api/app /app/app
COPY apps/api/migrations /app/migrations
COPY apps/api/alembic.ini /app/alembic.ini

ENV PATH="/opt/venv/bin:$PATH" \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

USER helix
EXPOSE 8000
CMD ["sh", "-c", "python -m app.db.migrate && exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
