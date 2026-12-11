# ── Build Stage ───────────────────────────────────────────────────────────────
FROM node:22-alpine AS builder

WORKDIR /app
COPY package*.json ./
# Nur Production-Dependencies installieren
RUN npm ci --omit=dev

# ── Runtime Stage ─────────────────────────────────────────────────────────────
FROM node:22-alpine AS runtime

# Sicherheit: kein Root-User
RUN addgroup -S bkapp && adduser -S bkapp -G bkapp \
    && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
    && rm -f /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack

WORKDIR /app

# Nur das nötigste aus Builder kopieren
COPY --from=builder /app/node_modules ./node_modules
COPY --chown=bkapp:bkapp . .

USER bkapp

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD wget -qO- http://localhost:3000/api/health/live || exit 1

CMD ["node", "server.js"]
