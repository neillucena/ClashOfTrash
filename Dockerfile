# Optional: use this if you deploy on Render as a Docker service instead of the Node runtime in render.yaml.
FROM node:20-alpine

WORKDIR /app
ENV NODE_ENV=production

# Install dependencies first (better layer caching)
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Copy the game (server.js, public/, images/, ...)
COPY --chown=node:node . .

USER node
# Render sets PORT automatically; server.js reads process.env.PORT
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:${PORT:-3000}/healthz || exit 1

CMD ["node", "server.js"]
