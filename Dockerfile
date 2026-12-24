# Debian slim, not Alpine: sharp (added at M5) has no musl prebuild for every
# architecture, and a native build failing on step 1 is the worst possible
# self-host experience.
FROM node:24-bookworm-slim AS build
WORKDIR /app

COPY package.json package-lock.json* ./
COPY packages/catalog/package.json packages/catalog/
COPY packages/contract/package.json packages/contract/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
RUN npm ci

COPY . .
RUN npm run build

FROM node:24-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json* ./
COPY packages/catalog/package.json packages/catalog/
COPY packages/contract/package.json packages/contract/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
# Only what the server needs to run. The page is already built, so React and the
# rest of the browser packages would be dead weight here.
RUN npm ci --omit=dev \
    --workspace @prumo/catalog --workspace @prumo/contract --workspace @prumo/server \
  && npm cache clean --force

COPY --from=build /app/packages/catalog/dist packages/catalog/dist
COPY --from=build /app/packages/contract/dist packages/contract/dist
COPY --from=build /app/apps/server/dist apps/server/dist
COPY --from=build /app/apps/web/dist apps/web/dist
# Fills the price index: docker compose exec prumo node scripts/coletar.mjs
COPY scripts/coletar.mjs scripts/

RUN mkdir -p /var/prumo/blobs && chown -R node:node /var/prumo
USER node
EXPOSE 3000
CMD ["node", "apps/server/dist/main.js"]
