FROM node:24-alpine@sha256:c20202e30389495313c0525dea9595a486ff2b09dda6bdf40bf95706e2498a54

ENV NODE_ENV=production \
    PORT=3001

WORKDIR /usr/src/app
RUN apk upgrade --no-cache && chown -R node:node /usr/src/app
USER node

COPY --chown=node:node package*.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

# npm installs dependencies during the build. The runtime starts Node directly.
USER root
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx
USER node

COPY --chown=node:node tracing.js ./
COPY --chown=node:node src ./src

EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD wget --quiet --tries=1 --spider http://localhost:${PORT}/healthz || exit 1

CMD ["node", "-r", "./tracing.js", "src/index.js"]
