# syntax=docker/dockerfile:1

# Stage 1: all dependencies (needed for the build, the Prisma CLI and seeding via tsx)
FROM node:22-alpine AS deps
RUN apk add --no-cache openssl
WORKDIR /app
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci

# Stage 2: Prisma client generation and TypeScript compilation
FROM deps AS build
COPY tsconfig.json ./
COPY src ./src
RUN npx prisma generate && npm run build

# Stage 3: runtime image
FROM node:22-alpine AS runtime
RUN apk add --no-cache openssl wget
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node package.json tsconfig.json ./
COPY --chown=node:node prisma ./prisma
COPY --chown=node:node docker-entrypoint.sh ./docker-entrypoint.sh
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=5s --start-period=60s --retries=5 \
  CMD wget -qO- http://127.0.0.1:${PORT:-3000}/api/health || exit 1
ENTRYPOINT ["./docker-entrypoint.sh"]
