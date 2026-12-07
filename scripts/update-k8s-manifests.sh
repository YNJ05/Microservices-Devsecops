#!/usr/bin/env bash
set -euo pipefail

if (( $# == 0 || $# % 2 != 0 )); then
  printf 'Usage : %s SERVICE REGISTRE/IMAGE@sha256:DIGEST [SERVICE IMAGE…]\n' "$0" >&2
  exit 1
fi

manifests_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../k8s" && pwd -P)
staging_dir=$(mktemp -d "$manifests_dir/.promotion.XXXXXX")
trap 'rm -rf -- "$staging_dir"' EXIT

registry='[a-z0-9]+([.-][a-z0-9]+)*(:[0-9]+)?'
repository_part='[a-z0-9]+([._-][a-z0-9]+)*'
declare -A seen_services=()
manifests=()

while (( $# > 0 )); do
  service=$1
  image=$2
  shift 2

  case "$service" in
    api-gateway|order-service|inventory-service|user-service|frontend) ;;
    *)
      printf 'Service inconnu : %s\n' "$service" >&2
      exit 1
      ;;
  esac
  if [[ ${seen_services[$service]:-} ]]; then
    printf 'Service fourni plusieurs fois : %s\n' "$service" >&2
    exit 1
  fi
  if [[ ! $image =~ ^${registry}/(${repository_part}/)*${service}@sha256:[0-9a-f]{64}$ ]]; then
    printf 'Référence par digest invalide pour %s.\n' "$service" >&2
    exit 1
  fi

  manifest="$service-deployment.yaml"
  source_file="$manifests_dir/$manifest"
  if [[ ! -f $source_file || -L $source_file ]]; then
    printf 'Manifeste indisponible : %s\n' "$manifest" >&2
    exit 1
  fi

  # The CartOps manifests use a block-style containers list with one named app container.
  if ! awk -v service="$service" -v image="$image" '
    /^      containers:$/ { in_containers = 1; selected = 0 }
    /^      [^[:space:]]/ && !/^      containers:$/ || /^---/ {
      in_containers = 0
      selected = 0
    }
    in_containers && /^        - / {
      selected = ($0 == "        - name: " service)
      if (selected) containers++
    }
    selected && match($0, /^          image: [^[:space:]#]+/) {
      print "          image: " image substr($0, RLENGTH + 1)
      images++
      next
    }
    { print }
    END { if (containers != 1 || images != 1) exit 1 }
  ' "$source_file" > "$staging_dir/$manifest"; then
    printf 'Image du conteneur %s introuvable ou ambiguë dans %s.\n' "$service" "$manifest" >&2
    exit 1
  fi

  chmod --reference="$source_file" "$staging_dir/$manifest"
  seen_services[$service]=1
  manifests+=("$manifest")
done

for manifest in "${manifests[@]}"; do
  if ! cmp -s -- "$manifests_dir/$manifest" "$staging_dir/$manifest"; then
    mv -- "$staging_dir/$manifest" "$manifests_dir/$manifest"
  fi
done
