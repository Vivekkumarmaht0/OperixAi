FROM node:22.19.0-bookworm-slim AS tools
RUN npm install -g pnpm@10.28.2
RUN install -d -o node -g node /repo/apps/web
WORKDIR /repo/apps/web
COPY --chown=node:node apps/web/package.json apps/web/pnpm-lock.yaml ./
USER node
RUN pnpm install --frozen-lockfile
COPY --chown=node:node apps/web/ ./
COPY --chown=node:node packages/contracts/ /repo/packages/contracts/
ENV NEXT_TELEMETRY_DISABLED=1
FROM tools AS web
RUN pnpm build
CMD ["pnpm","start","--hostname","0.0.0.0"]
FROM tools AS browser
USER root
RUN pnpm exec playwright install --with-deps chromium
CMD ["pnpm","e2e"]
