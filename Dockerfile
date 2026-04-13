# PACU Signal Gap Analyzer - Docker Configuration
# Multi-stage build: Python analysis engine + Node.js API + Web frontend

FROM python:3.11-slim AS python-deps

WORKDIR /app

# Install Python dependencies
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Python source
COPY src/python/ ./src/python/

# Data files
COPY data/ ./data/

# Node.js base
FROM node:20-alpine AS node-deps

WORKDIR /app

# Install Python for the analysis script
RUN apk add --no-cache python3 py3-pip

COPY package*.json ./
RUN npm ci --ignore-scripts

# TypeScript source
COPY tsconfig.json .
COPY src/ts/ ./src/ts/

# Build TypeScript
RUN npm run build

# Final production image
FROM node:20-alpine AS production

WORKDIR /app

# Install Python and system dependencies
RUN apk add --no-cache python3 py3-pip tini

# Copy Python analysis layer
COPY --from=python-deps /app/src/python/ ./src/python/
COPY --from=python-deps /app/data/ ./data/
COPY --from=python-deps /usr/local/lib/python3.11/site-packages/ /usr/local/lib/python3.11/site-packages/

# Copy Node.js API server
COPY --from=node-deps /app/dist/ ./dist/
COPY --from=node-deps /app/node_modules/ ./node_modules/
COPY --from=node-deps /app/package*.json ./

# Copy web frontend
COPY src/web/ ./src/web/

# Create non-root user for security
RUN addgroup -g 1001 -S nodejs && \
    adduser -S nodejs -u 1001

USER nodejs

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD wget --no-verbose --tries=1 --spider http://localhost:3000/api/health || exit 1

# Expose API port
EXPOSE 3000

# Use tini as init system
ENTRYPOINT ["tini", "--"]
CMD ["sh", "-c", "python3 src/python/cli.py analyze --batch && node dist/api/server.js"]