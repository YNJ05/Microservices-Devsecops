#!/usr/bin/env bash
set -euo pipefail

if (( $# == 0 || $# % 2 != 0 )); then
    echo "Usage: $0 <service> <repository@sha256:digest> [<service> <repository@sha256:digest> ...]" >&2
    exit 1
fi

manifest_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../k8s" && pwd)
image_line='^([[:blank:]]+image:[[:blank:]]*).*$'
declare -A images
services=()

while (( $# > 0 )); do
    service=$1
    image=$2
    shift 2

    case "$service" in
        api-gateway | order-service | inventory-service | user-service | frontend) ;;
        *)
            echo "Service inconnu : $service." >&2
            exit 1
            ;;
    esac

    image_reference="^([a-z0-9][a-z0-9._:-]*/)+$service@sha256:[a-f0-9]{64}$"
    if [[ ! $image =~ $image_reference ]]; then
        echo "Référence d'image par digest invalide pour $service." >&2
        exit 1
    fi
    if [[ -n ${images[$service]+present} ]]; then
        echo "Le service $service est fourni plusieurs fois." >&2
        exit 1
    fi

    manifest="$manifest_dir/$service-deployment.yaml"
    if [[ ! -f $manifest ]] || [[ $(grep -Ec "$image_line" "$manifest") != 1 ]]; then
        echo "Le manifeste de $service doit contenir exactement une déclaration d'image." >&2
        exit 1
    fi

    services+=("$service")
    images[$service]=$image
done

for service in "${services[@]}"; do
    manifest="$manifest_dir/$service-deployment.yaml"
    sed -i -E "s|$image_line|\1${images[$service]}|" "$manifest"
    echo "$service → ${images[$service]}"
done
