#!/usr/bin/env bash
set -euo pipefail

: "${AZURE_GITOPS_REPO_URL:?Set the GitOps repository URL in Jenkins}"
: "${IMAGE_TAG:?Set IMAGE_TAG}"
if [[ ! $AZURE_GITOPS_REPO_URL =~ ^https://github\.com/[A-Za-z0-9-]+/[A-Za-z0-9_.-]+\.git$ ]]; then
    printf 'Use the HTTPS GitHub clone URL for the Azure GitOps repository.\n' >&2
    exit 1
fi

source_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT
git clone --quiet --depth 1 --branch main "$AZURE_GITOPS_REPO_URL" "$scratch/gitops"
extra_args=()
if [[ "${AZURE_USE_MANAGED_IDENTITY_PULL:-false}" == "true" ]]; then
    extra_args+=(--no-pull-secret)
fi
if [[ -n "${AZURE_TELEMETRY_CLIENT_IDS:-}" ]]; then
    extra_args+=(--aks-telemetry-identities "$AZURE_TELEMETRY_CLIENT_IDS")
fi
python3 "$source_dir/scripts/prepare-azure-gitops.py" "${extra_args[@]}" "$scratch/gitops" "$source_dir/.gitops-images"
git -C "$scratch/gitops" add -- apps/microservices
if git -C "$scratch/gitops" diff --cached --quiet; then
    printf 'Les digests publiés sont déjà présents dans Git.\n'
    exit 0
fi

branch="gitops/${IMAGE_TAG}-azure"
git -C "$scratch/gitops" -c user.name='Jenkins CI Bot' -c user.email='ci-bot@jenkins.local' \
    commit -m "ci(gitops): promote Azure release $IMAGE_TAG"
git -C "$scratch/gitops" push origin "HEAD:refs/heads/$branch"
printf '%s\n' "${AZURE_GITOPS_REPO_URL%.git}/compare/main...$branch?expand=1"
