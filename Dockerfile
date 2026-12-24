FROM node:24-bookworm-slim AS ui
WORKDIR /build
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-fund --no-audit --registry=https://registry.npmjs.org
COPY scripts/build.mjs ./scripts/build.mjs
COPY web/app.css web/main.jsx web/art.jsx web/index.html ./web/
RUN npm run build

FROM python:3.12-slim-bookworm
WORKDIR /opt/kite
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_DISABLE_PIP_VERSION_CHECK=1
COPY requirements.txt ./
RUN python -m pip install --no-cache-dir --require-hashes --only-binary=:all: --index-url https://pypi.org/simple -r requirements.txt && python -m pip check
COPY --chown=10001:10001 server/__init__.py server/main.py ./server/
COPY --chown=10001:10001 --from=ui /build/dist/ ./dist/
USER 10001:10001
EXPOSE 8207
CMD ["python","-B","-m","uvicorn","server.main:app","--host","0.0.0.0","--port","8207","--no-access-log","--no-proxy-headers"]
