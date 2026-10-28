FROM node:20-alpine

ENV NODE_ENV=production \
    PORT=3002

WORKDIR /usr/src/app
RUN chown -R node:node /usr/src/app
USER node

COPY --chown=node:node package*.json ./
RUN npm ci --only=production --ignore-scripts && npm cache clean --force

COPY --chown=node:node tracing.js ./
COPY --chown=node:node src ./src

EXPOSE 3002

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD wget --quiet --tries=1 --spider http://localhost:${PORT}/healthz || exit 1

CMD ["npm", "start"]
