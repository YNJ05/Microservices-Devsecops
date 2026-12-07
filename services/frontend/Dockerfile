# ==============================================================================
# Frontend - Nginx Alpine
# Serves static web UI and proxies traffic to Express API Gateway
# ==============================================================================
FROM nginx:alpine@sha256:7fc0fb4af7bf006aeb31aea88069976060f8f0a0a86b667126742cc17f4e31ae

# Apply available Alpine security updates and remove the default static assets.
RUN apk upgrade --no-cache && rm -rf /usr/share/nginx/html/*

COPY nginx-main.conf /etc/nginx/nginx.conf
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Copy frontend static assets
COPY public /usr/share/nginx/html

USER 101:101
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD wget --quiet --tries=1 --spider http://127.0.0.1:8080/ || exit 1

ENTRYPOINT ["nginx"]
CMD ["-g", "daemon off;"]
