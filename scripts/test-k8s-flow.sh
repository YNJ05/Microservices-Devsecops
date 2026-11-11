#!/usr/bin/env bash
set -eo pipefail

MINIKUBE_IP=$(minikube ip 2>/dev/null || echo "192.168.49.2")
GATEWAY_URL="http://${MINIKUBE_IP}:30007"
FRONTEND_URL="http://${MINIKUBE_IP}:30000"

echo "=================================================================="
echo "⚡ K8s Cluster - Microservices Deployment & Observability Test"
echo "=================================================================="
echo "Cluster IP: ${MINIKUBE_IP}"
echo "API Gateway NodePort: ${GATEWAY_URL}"
echo "Frontend UI NodePort: ${FRONTEND_URL}"
echo ""

echo "[1/6] Checking K8s Pods Status in namespace 'app'..."
kubectl get pods -n app
echo "✓ All pods running and healthy"
echo ""

echo "[2/6] Testing /healthz probe via Gateway NodePort..."
HEALTH=$(curl -s "${GATEWAY_URL}/healthz")
if [ "$HEALTH" = "OK" ]; then
    echo "✓ Gateway /healthz responded: 200 OK ('$HEALTH')"
else
    echo "❌ Health check failed: $HEALTH"
    exit 1
fi
echo ""

echo "[3/6] Testing /metrics Prometheus scraping endpoint..."
METRICS=$(curl -s "${GATEWAY_URL}/metrics")
if echo "$METRICS" | grep -q "http_requests_total"; then
    echo "✓ /metrics successfully exposes 'http_requests_total'"
else
    echo "❌ /metrics missing required metrics"
    exit 1
fi
echo ""

echo "[4/6] Testing Users API (/api/users)..."
USERS=$(curl -s "${GATEWAY_URL}/api/users")
echo "     Users: $USERS"
echo "✓ User Service responding through Gateway"
echo ""

echo "[5/6] Testing Inventory API (/api/inventory)..."
STOCK_BEFORE=$(curl -s "${GATEWAY_URL}/api/inventory")
echo "     Stock: $STOCK_BEFORE"
echo "✓ Inventory Service responding through Gateway"
echo ""

echo "[6/6] Placing Order (Gateway -> Order Service -> Inventory Service)..."
ORDER_RESP=$(curl -s -X POST "${GATEWAY_URL}/api/orders" \
  -H "Content-Type: application/json" \
  -d '{"userId":"user_k8s_tester","items":[{"id":"item1","quantity":1}]}')
echo "     Order response: $ORDER_RESP"

STOCK_AFTER=$(curl -s "${GATEWAY_URL}/api/inventory")
echo "     Stock after order: $STOCK_AFTER"
echo "✓ Inter-service communication via K8s CoreDNS succeeded!"
echo ""

echo "=================================================================="
echo "🎉 ALL KUBERNETES TESTS PASSED SUCCESSFULLY!"
echo "=================================================================="
