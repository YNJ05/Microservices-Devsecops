#!/usr/bin/env bash
set -euo pipefail

: "${IMAGE_PREFIX:?Set IMAGE_PREFIX}" "${IMAGE_TAG:?Set IMAGE_TAG}"
export IMAGE_PREFIX IMAGE_TAG

scratch=$(mktemp -d)
project="msapp-ci-${scratch##*.}"
compose_net="${project,,}_default"
attached_container=""
compose=(docker compose --project-name "${project,,}" --file "$scratch/compose.yaml")
cleanup() {
    result=$?
    if ((result != 0)); then
        "${compose[@]}" logs --no-color >&2 || true
    fi
    if [[ -n $attached_container ]]; then
        docker network disconnect "$compose_net" "$attached_container" >/dev/null 2>&1 || true
    fi
    "${compose[@]}" down --timeout 5 || true
    rm -f -- "$scratch/compose.yaml"
    rmdir "$scratch"
    exit "$result"
}
trap cleanup EXIT

cat > "$scratch/compose.yaml" <<'YAML'
services:
  frontend:
    image: ${IMAGE_PREFIX}/frontend:${IMAGE_TAG}
    ports: ["127.0.0.1::8080"]
    depends_on:
      - api-gateway
  api-gateway:
    image: ${IMAGE_PREFIX}/api-gateway:${IMAGE_TAG}
    depends_on:
      - user-service
      - order-service
      - inventory-service
    environment:
      ORDER_SERVICE_URL: http://order-service:3001
      INVENTORY_SERVICE_URL: http://inventory-service:3002
      USER_SERVICE_URL: http://user-service:3003
  order-service:
    image: ${IMAGE_PREFIX}/order-service:${IMAGE_TAG}
    depends_on:
      - inventory-service
    environment:
      INVENTORY_SERVICE_URL: http://inventory-service:3002
  inventory-service:
    image: ${IMAGE_PREFIX}/inventory-service:${IMAGE_TAG}
  user-service:
    image: ${IMAGE_PREFIX}/user-service:${IMAGE_TAG}
YAML

"${compose[@]}" up --detach --no-build --pull never
if [[ -f /.dockerenv ]] && docker network connect "$compose_net" "$(hostname)" >/dev/null 2>&1; then
    attached_container="$(hostname)"
    url="http://frontend:8080"
else
    url="http://$("${compose[@]}" port frontend 8080)"
fi
for ((attempt = 1; attempt <= 30; attempt++)); do
    if curl -fsS --max-time 2 "$url/gateway-health" 2>/dev/null | jq -e '
        .services | [.users.status, .orders.status, .inventory.status] | all(. == "UP")
      ' >/dev/null; then
        bash "$(dirname -- "${BASH_SOURCE[0]}")/check-order-flow.sh" "$url"
        exit
    fi
    sleep 2
done
printf 'Les services de la release ne sont pas prêts.\n' >&2
exit 1
