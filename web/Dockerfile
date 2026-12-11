# Build context is the repository root:  docker build -f web/Dockerfile -t krg-web --build-arg API_BASE_URL=http://api:5000 .
FROM node:24-slim AS build
ENV CI=true
RUN corepack enable
WORKDIR /repo
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY api/package.json api/
COPY web/package.json web/
RUN pnpm install --frozen-lockfile --filter web...
COPY web web
# The /api/* rewrite is fixed at build time: say where the API is as seen from this container.
ARG API_BASE_URL=http://api:5000
ENV API_BASE_URL=$API_BASE_URL NEXT_TELEMETRY_DISABLED=1
RUN pnpm --filter web build

FROM node:24-slim
# The page server also reads the public branding (site name and logo) from the API at run time.
ARG API_BASE_URL=http://api:5000
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=4000 HOSTNAME=0.0.0.0 API_BASE_URL=$API_BASE_URL
WORKDIR /app
COPY --from=build /repo/web/.next/standalone ./
COPY --from=build /repo/web/.next/static web/.next/static
COPY --from=build /repo/web/public web/public
USER node
EXPOSE 4000
CMD ["node", "web/server.js"]
