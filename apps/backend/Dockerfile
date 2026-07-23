# Multi-stage build for the backend API.
# Build context MUST be the repository root (monorepo): `docker build -f apps/backend/Dockerfile .`
# syntax=docker/dockerfile:1

# ---- Base: pnpm via corepack ----
FROM node:20-slim AS base
ENV PNPM_HOME=/pnpm
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable
WORKDIR /repo

# ---- Dependencies (cached on lockfile) ----
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json tsconfig.base.json ./
COPY packages/config-eslint/package.json packages/config-eslint/
COPY apps/backend/package.json apps/backend/
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile

# ---- Build ----
FROM deps AS build
COPY . .
RUN pnpm --filter @smartcatalogue/backend build

# ---- Runtime (production deps only) ----
FROM base AS runtime
ENV NODE_ENV=production
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/backend/package.json apps/backend/
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile --prod
COPY --from=build /repo/apps/backend/dist ./apps/backend/dist
USER node
EXPOSE 3000
CMD ["node", "apps/backend/dist/main.js"]
