FROM node:20-alpine AS base

# Install dependencies only when needed
FROM base AS deps
RUN apk add --no-cache libc6-compat python3 make g++
WORKDIR /app

# Copy package files
COPY package*.json ./

# Install dependencies
RUN npm install

# Rebuild the source code only when needed
FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Set environment variables for build
ENV NEXT_TELEMETRY_DISABLED 1

# Build arguments for NEXT_PUBLIC_* variables (must be set at build time)
ARG NEXT_PUBLIC_GEMINI_API_KEY
ENV NEXT_PUBLIC_GEMINI_API_KEY=$NEXT_PUBLIC_GEMINI_API_KEY

# Build the application
RUN npm run build

# Production image, copy all the files and run next
FROM base AS runner
WORKDIR /app

ENV NODE_ENV production
ENV NEXT_TELEMETRY_DISABLED 1

RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nextjs

# Copy necessary files
COPY --from=builder /app/public ./public

# Set the correct permission for prerender cache
RUN mkdir .next
RUN chown nextjs:nodejs .next

# Automatically leverage output traces to reduce image size
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

# Copy HTTPS proxy and startup script
COPY --from=builder --chown=nextjs:nodejs /app/https-proxy.js ./https-proxy.js
COPY --from=builder --chown=nextjs:nodejs /app/start.sh ./start.sh
RUN chmod +x /app/start.sh

# Create data directory for SQLite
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

