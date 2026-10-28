#!/usr/bin/env bash
set -eo pipefail

# ==============================================================================
# Script: update-k8s-manifests.sh
# Purpose: Updates image tags in declarative Kubernetes manifests for GitOps CD.
# Reference: INPT Report Chapter 2 - Section 2.2.3 (Listing 2.4)
# ==============================================================================

SERVICE_INPUT="${1:-}"
IMAGE_REPO="${2:-devsecops}"
IMAGE_TAG="${3:-latest}"

if [ -z "$SERVICE_INPUT" ]; then
    echo "❌ ERROR: Missing arguments."
    echo "Usage:   $0 <service-name|all> <image-repository-prefix> <image-tag>"
    echo "Example: $0 api-gateway YNJ05 v1.0.1"
    echo "Example: $0 all devsecops v1.0.42"
    exit 1
fi

MANIFEST_DIR="k8s"

update_single_service() {
    local svc="$1"
    local manifest="${MANIFEST_DIR}/${svc}-deployment.yaml"
    local full_image="${IMAGE_REPO}/${svc}:${IMAGE_TAG}"

    if [ ! -f "$manifest" ]; then
        echo "⚠️  Warning: Manifest file '$manifest' not found. Skipping."
        return 0
    fi

    echo "🔄 Updating $manifest -> image: $full_image"
    # Match lines like 'image: ...' and replace with target image tag
    sed -i "s|image: .*|image: ${full_image}|g" "$manifest"
}

if [ "$SERVICE_INPUT" = "all" ]; then
    SERVICES=("api-gateway" "order-service" "inventory-service" "user-service" "frontend")
    for s in "${SERVICES[@]}"; do
        update_single_service "$s"
    done
else
    update_single_service "$SERVICE_INPUT"
fi

# Git Commit & Push (if running inside a Git working tree)
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    git config user.name "Jenkins CI Bot"
    git config user.email "ci-bot@jenkins.local"
    
    # Check if there are changes to commit
    if git status --porcelain k8s/ | grep -q "M"; then
        echo "📝 Staging updated Kubernetes manifests..."
        git add k8s/*-deployment.yaml
        git commit -m "ci(gitops): update $SERVICE_INPUT image to $IMAGE_REPO/*:$IMAGE_TAG [skip ci]"
        
        echo "🚀 Pushing changes to remote repository..."
        git push origin HEAD:main
        echo "✅ GitOps manifests updated and pushed! Argo CD will auto-sync."
    else
        echo "ℹ️  No manifest changes detected. Nothing to commit."
    fi
fi
