#!/usr/bin/env bash
echo "🚀 Démarrage du cluster Minikube..."
minikube start
echo ""
echo "🔍 Vérification de la santé des microservices..."
sleep 5
./test-k8s-flow.sh
