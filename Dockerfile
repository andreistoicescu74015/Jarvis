# Production image for the WhatsApp bot: small, non-root, text-only (no media deps).
FROM node:26-slim@sha256:733cc443cf6497f7bbaa3e522c0367f36a806b53713eae68cbc28bfbc5e8849b

ENV NODE_ENV=production
WORKDIR /app

# Node has its own root certificates; the engine of the Copilot SDK reads the ones of the system.
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates \
  && rm -rf /var/lib/apt/lists/*

# Production dependencies only. The optional ones are the engine of the Copilot SDK for this platform.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev \
  && rm -rf node_modules/@microsoft/copilot-sdk-linuxmusl-* \
  && npm cache clean --force

# Application source, and the commit it is from, which `jarvis status` shows.
COPY src ./src
ARG COMMIT=
ENV JARVIS_COMMIT=$COMMIT

# Runtime data (auth session + sqlite) lives on a mounted volume, owned by `node`.
RUN mkdir -p /app/data && chown node:node /app/data
USER node
VOLUME /app/data

# The bot writes data/health while it is connected to WhatsApp, and an old file makes the container unhealthy.
# Docker does not restart it for that; deploy/update.sh reads the state after an update.
HEALTHCHECK --interval=30s --timeout=5s --start-period=90s --retries=3 CMD ["node", "src/health-check.js"]

CMD ["node", "src/whatsapp-main.js"]
