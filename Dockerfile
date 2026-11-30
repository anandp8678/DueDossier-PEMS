# syntax=docker/dockerfile:1
# Stage 1: build the SPA (Node exists only here, never in the final image)
FROM node:22-slim AS frontend
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
COPY docs/openapi.json /app/docs/openapi.json
RUN npm run build

# Stage 2: runtime. Pango/HarfBuzz + fonts are for WeasyPrint (Hindi/Malayalam shaping, Stage 9).
FROM python:3.13-slim AS runtime
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 UV_COMPILE_BYTECODE=1
RUN apt-get update && apt-get install -y --no-install-recommends \
      libpango-1.0-0 libpangoft2-1.0-0 libharfbuzz0b libfontconfig1 \
      fonts-noto-core fonts-noto-ui-core fonts-noto-extra curl \
    && rm -rf /var/lib/apt/lists/*
COPY --from=ghcr.io/astral-sh/uv:0.11 /uv /usr/local/bin/uv
WORKDIR /app/backend
COPY backend/pyproject.toml backend/uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
ENV PATH="/app/backend/.venv/bin:$PATH"
COPY backend/ ./
COPY --from=frontend /app/frontend/dist /app/frontend/dist
ENV FRONTEND_DIST=/app/frontend/dist DJANGO_SETTINGS_MODULE=config.settings.prod
RUN useradd --create-home --uid 10001 app \
    && mkdir -p /data/private /app/backend/staticfiles && chown -R app /data /app/backend/staticfiles
USER app
ENV PRIVATE_STORAGE_ROOT=/data/private
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s CMD curl -fsS http://127.0.0.1:8000/api/health || exit 1
CMD ["gunicorn", "config.wsgi", "-b", "0.0.0.0:8000", "--workers", "3", "--access-logfile", "-"]
