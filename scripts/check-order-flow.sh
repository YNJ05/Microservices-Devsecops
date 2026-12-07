#!/usr/bin/env bash
set -euo pipefail

url=${1:?Usage: check-order-flow.sh BASE_URL}
curl -fsS --max-time 10 "$url/" >/dev/null
curl -fsS --max-time 10 "$url/gateway-health" | jq -e '
  .services | [.users.status, .orders.status, .inventory.status] | all(. == "UP")
' >/dev/null

before=$(curl -fsS --max-time 10 "$url/api/inventory" | jq -er '.item3')
test "$before" -ge 2

response=$(mktemp)
trap 'rm -f -- "$response"' EXIT
status=$(curl -sS --max-time 10 -o "$response" -w '%{http_code}' \
  -H 'Content-Type: application/json' -d '{"item":"item3","quantity":2}' "$url/api/orders")
test "$status" = 201
jq -er 'select(.success == true) | .orderId' "$response"

after=$(curl -fsS --max-time 10 "$url/api/inventory" | jq -er '.item3')
test "$after" -eq "$((before - 2))"
printf 'HTTP %s, stock item3 %s -> %s\n' "$status" "$before" "$after"
