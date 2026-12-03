# CarbonClock API - works on Render, Railway, Fly.io or any Docker host.
FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
# avatars are written here; mount a volume on /app/uploads to keep them across deploys
RUN mkdir -p uploads/profile && chown -R node:node /app
USER node
EXPOSE 5000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD wget -qO- http://127.0.0.1:${PORT:-5000}/api/v1/health || exit 1
CMD ["node", "server.js"]
