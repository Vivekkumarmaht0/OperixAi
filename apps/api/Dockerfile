FROM ghcr.io/astral-sh/uv:0.13.10-python3.12-trixie-slim
RUN useradd --create-home app && install -d -o app -g app /repo/apps/api
WORKDIR /repo/apps/api
COPY --chown=app:app apps/api/pyproject.toml apps/api/uv.lock ./
USER app
RUN uv sync --frozen --no-install-project
ENV PATH="/repo/apps/api/.venv/bin:$PATH" PYTHONDONTWRITEBYTECODE=1
COPY --chown=app:app apps/api/ ./
COPY --chown=app:app packages/contracts/ /repo/packages/contracts/
CMD ["uvicorn","app.main:application","--factory","--host","0.0.0.0","--port","8100","--no-access-log","--no-proxy-headers"]
