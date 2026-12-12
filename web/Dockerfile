# glibc base: DuckDB's primary build target (better-sqlite3 and DuckDB ship prebuilt binaries for it)
FROM node:20-bookworm-slim AS base

# Install dependencies only when needed
FROM base AS deps
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app

# Copy package files
COPY package*.json ./

# Install dependencies
RUN npm ci

# Rebuild the source code only when needed
FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Set environment variables for build
ENV NEXT_TELEMETRY_DISABLED 1
ARG NEXT_PUBLIC_USE_DEMO_DATA=false

# Build the application
RUN npm run build

# Production image, copy all the files and run next
FROM base AS runner
WORKDIR /app

ENV NODE_ENV production
ENV NEXT_TELEMETRY_DISABLED 1

# wget is used by the collector service, which runs from this image
RUN apt-get update \
  && apt-get install -y --no-install-recommends wget \
  && rm -rf /var/lib/apt/lists/*

RUN groupadd --system --gid 1001 nodejs
RUN useradd --system --uid 1001 --gid nodejs nextjs

# Copy necessary files
COPY --from=builder /app/public ./public

# Set the correct permission for prerender cache
RUN mkdir .next
RUN chown nextjs:nodejs .next

# Automatically leverage output traces to reduce image size
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

# DuckDB loads its platform-specific native binding dynamically, which output tracing can miss
COPY --from=builder --chown=nextjs:nodejs /app/node_modules/@duckdb ./node_modules/@duckdb

# Copy HTTPS proxy and startup script
COPY --from=builder --chown=nextjs:nodejs /app/https-proxy.js ./https-proxy.js
COPY --from=builder --chown=nextjs:nodejs /app/start.sh ./start.sh
RUN chmod +x /app/start.sh

# Data directory for SQLite (settings/users), DuckDB (metrics) and generated secrets
RUN mkdir -p /app/data && chown nextjs:nodejs /app/data

# Create certs directory for SSL certificates (will be mounted from host)
RUN mkdir -p /app/certs && chown nextjs:nodejs /app/certs

USER nextjs

# Expose both HTTP and HTTPS ports
EXPOSE 3000
EXPOSE 3443

ENV PORT 3000
ENV HTTPS_PORT 3443
ENV HOSTNAME "0.0.0.0"

# Start with our custom script that runs both HTTP and HTTPS
CMD ["/app/start.sh"]
