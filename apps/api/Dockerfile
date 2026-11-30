# Build from the repository root: docker build -f apps/api/Dockerfile .
FROM node:24.21.0-alpine AS build
RUN corepack enable
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY apps/api/package.json apps/api/
COPY apps/api/prisma apps/api/prisma
COPY apps/api/prisma.config.ts apps/api/
RUN pnpm install --frozen-lockfile --filter api
COPY apps/api apps/api
RUN pnpm --filter api build && pnpm --filter api deploy --prod /out
# @prisma/client lists the Prisma CLI as an optional peer, so the deploy brings the
# CLI, Studio, an embedded Postgres and TypeScript along. The generated client only
# needs @prisma/client/runtime; migrations run from the separate "migrate" target.
RUN cd /out/node_modules/.pnpm && rm -rf prisma@* @prisma+studio-core@* @prisma+engines@*     @prisma+engines-version@* @prisma+fetch-engine@* @prisma+get-platform@*     @electric-sql+pglite* typescript@* effect@*

# One-off job: apply database migrations (docker compose run --rm migrate).
FROM build AS migrate
WORKDIR /repo/apps/api
CMD ["npx", "prisma", "migrate", "deploy"]

# Runtime: production dependencies and compiled code only, as a non-root user.
FROM node:24.21.0-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /out/node_modules ./node_modules
COPY --from=build --chown=node:node /out/package.json ./package.json
COPY --from=build --chown=node:node /repo/apps/api/dist ./dist
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --retries=5 CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "dist/main.js"]
