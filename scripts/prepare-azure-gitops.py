#!/usr/bin/env python3
"""Seed or promote all five ACR digests in a local GitOps checkout."""

import argparse
import json
import re
import shutil
from pathlib import Path
from tempfile import TemporaryDirectory

SERVICES = ("frontend", "api-gateway", "user-service", "order-service", "inventory-service")
SOURCE = Path(__file__).resolve().parents[1] / "k8s"


def read_references(path):
    images = {}
    registries = set()

    for line in path.read_text().splitlines():
        if not line.strip():
            continue
        columns = line.split()
        if len(columns) != 2 or columns[0] not in SERVICES:
            raise ValueError(f"Expected a service and its ACR digest in {path}: {line}")
        service, image = columns
        match = re.fullmatch(
            rf"([a-z0-9][a-z0-9-]{{3,61}}[a-z0-9]\.azurecr\.io)/{service}@(sha256:[a-f0-9]{{64}})", image
        )
        if not match or service in images:
            raise ValueError(f"Invalid or duplicate ACR digest for {service}")
        registries.add(match[1])
        images[service] = (image.split("@", 1)[0], match[2])

    if set(images) != set(SERVICES) or len(registries) != 1:
        raise ValueError("Provide all five service digests from the same ACR registry")
    return images


def kustomization(**fields):
    return {"apiVersion": "kustomize.config.k8s.io/v1beta1", "kind": "Kustomization", **fields}


def seed_base(base):
    if base.exists():
        return
    base.parent.mkdir(parents=True, exist_ok=True)
    deployments = [f"{service}-deployment.yaml" for service in SERVICES]

    with TemporaryDirectory(dir=base.parent) as temp:
        staged = Path(temp) / "base"
        staged.mkdir()
        for name in deployments:
            shutil.copyfile(SOURCE / name, staged / name)
        shutil.copyfile(SOURCE / "security/network-policies.yaml", staged / "network-policies.yaml")
        (staged / "kustomization.yaml").write_text(
            json.dumps(kustomization(resources=deployments + ["network-policies.yaml"]), indent=2) + "\n"
        )
        staged.rename(base)


def patch(target, operations):
    # A Kustomize inline JSON 6902 patch is a string in the Kustomization object.
    return {"target": target, "patch": json.dumps(operations)}


def make_overlay(base, references, include_pull_secret=True):
    images = []
    for service in SERVICES:
        manifest = (base / f"{service}-deployment.yaml").read_text()
        (current_image,) = re.findall(r"^          image: (\S+)", manifest, re.M)
        source_name = current_image.split("@", 1)[0]
        if ":" in source_name.rsplit("/", 1)[-1]:
            source_name = source_name.rsplit(":", 1)[0]
        new_name, digest = references[service]
        images.append({"name": source_name, "newName": new_name, "digest": digest})

    patches = []
    if include_pull_secret:
        patches.append(
            patch({"kind": "Deployment"}, [
                {"op": "add", "path": "/spec/template/spec/imagePullSecrets", "value": [{"name": "acr-pull"}]},
            ])
        )
    patches.extend([
        patch({"kind": "Deployment", "name": "api-gateway|inventory-service|order-service|user-service"}, [
            {"op": "add", "path": "/spec/template/spec/containers/0/env/-", "value": {
                "name": "OTEL_SDK_DISABLED", "value": "true",
            }},
        ]),
        patch({"kind": "Service", "name": "frontend-svc"}, [
            {"op": "replace", "path": "/spec/type", "value": "ClusterIP"},
            {"op": "replace", "path": "/spec/ports", "value": [
                {"port": 80, "targetPort": 8080, "protocol": "TCP"},
            ]},
        ]),
        patch({"kind": "Deployment", "name": "inventory-service|order-service|user-service"}, [
            {"op": "add", "path": "/spec/strategy", "value": {"type": "Recreate"}},
        ]),
    ])

    return kustomization(
        namespace="app",
        resources=["../../base"],
        images=images,
        patches=patches,
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("checkout", type=Path, help="Existing checkout of the GitOps repository")
    parser.add_argument("digests", type=Path, help="Artifact with one 'service image@sha256:…' line per service")
    parser.add_argument(
        "--no-pull-secret",
        action="store_true",
        help="Omit imagePullSecrets (for AKS clusters using kubelet Managed Identity AcrPull)",
    )
    args = parser.parse_args()

    try:
        references = read_references(args.digests)
        checkout = args.checkout.resolve()
        if checkout == SOURCE.parent or not (checkout / ".git").exists():
            raise ValueError("Select a separate, existing GitOps checkout")
        app = checkout / "apps/microservices"
        base = app / "base"
        seed_base(base)
        rendered = make_overlay(base, references, include_pull_secret=not args.no_pull_secret)
        overlay = app / "overlays/dev"
        overlay.mkdir(parents=True, exist_ok=True)
        with TemporaryDirectory(dir=overlay) as temp:
            staged = Path(temp) / "kustomization.yaml"
            staged.write_text(json.dumps(rendered, indent=2) + "\n")
            staged.replace(overlay / staged.name)
    except (OSError, ValueError) as error:
        parser.exit(1, f"{error}\n")
    print(overlay / "kustomization.yaml")


if __name__ == "__main__":
    main()
