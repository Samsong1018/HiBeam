# HiBeam for local use (docker compose). One image runs the server, the seed script and the demo agents;
# compose picks the command. Not for production: see the README for a real deployment.
FROM node:22-slim

WORKDIR /app

# production dependencies only (npm ci needs the lockfile)
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# the server, the shared client, APP1's agent and template, APP2's import code and workbook, the seed script
# (.dockerignore keeps .env, mcp/.env, tests and docs out)
COPY Web ./Web
COPY sdk ./sdk
COPY APP1 ./APP1
COPY APP2 ./APP2
COPY tools/seed-local.mjs ./tools/seed-local.mjs

# empty folders the compose volumes mount over; creating them as "node" lets a new named volume inherit that owner
RUN mkdir -p /data/secrets /seed-push /seed-private && chown node:node /data/secrets /seed-push /seed-private

USER node
EXPOSE 8000
CMD ["node", "Web/backend/server.js"]
