FROM node:20-alpine

WORKDIR /app

# Install dependencies first (better layer caching)
COPY package*.json ./
RUN npm ci --omit=dev

# Copy the game (server.js, public/, images/, ...)
COPY . .

ENV NODE_ENV=production
# Render sets PORT automatically; server.js reads process.env.PORT
EXPOSE 3000

CMD ["node", "server.js"]
