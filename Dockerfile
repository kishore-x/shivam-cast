FROM node:22-alpine
ENV NODE_ENV=production APP_MODE=production DATA_DIR=/data PORT=4485
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY server.js ./
COPY lib ./lib
COPY public ./public
COPY scripts ./scripts
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 4485
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD wget -qO- http://127.0.0.1:4485/healthz || exit 1
CMD ["node", "server.js"]
