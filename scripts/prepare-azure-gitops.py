#!/usr/bin/env python3
"""Seed or promote all five ACR digests in a local GitOps checkout."""

import argparse
import json
import re
import shutil
from pathlib import Path
from tempfile import TemporaryDirectory

BACKENDS = ("api-gateway", "user-service", "order-service", "inventory-service")
SERVICES = ("frontend",) + BACKENDS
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


def write_aks_observability_resources(overlay, telemetry_identities):
    service_accounts = "\n---\n".join(
        json.dumps(
            {
                "apiVersion": "v1",
                "kind": "ServiceAccount",
                "metadata": {
                    "name": svc,
                    "namespace": "app",
                    "annotations": {
                        "azure.workload.identity/client-id": telemetry_identities[svc],
                    },
                },
            },
            indent=2,
        )
        for svc in BACKENDS
    )
    (overlay / "service-accounts.yaml").write_text(service_accounts + "\n")

    pod_monitor = {
        "apiVersion": "azmonitoring.coreos.com/v1",
        "kind": "PodMonitor",
        "metadata": {"name": "microservices", "namespace": "app"},
        "spec": {
            "labelLimit": 63,
            "labelNameLengthLimit": 511,
            "labelValueLengthLimit": 1023,
            "selector": {
                "matchExpressions": [
                    {"key": "app", "operator": "In", "values": list(BACKENDS)},
                ]
            },
            "podTargetLabels": ["app"],
            "podMetricsEndpoints": [{"port": "http", "path": "/metrics"}],
        },
    }
    (overlay / "pod-monitor.yaml").write_text(json.dumps(pod_monitor, indent=2) + "\n")

    netpols = "\n---\n".join([
        json.dumps(
            {
                "apiVersion": "networking.k8s.io/v1",
                "kind": "NetworkPolicy",
                "metadata": {"name": "azure-prometheus-scrape", "namespace": "app"},
                "spec": {
                    "podSelector": {
                        "matchExpressions": [
                            {"key": "app", "operator": "In", "values": list(BACKENDS)},
                        ]
                    },
                    "policyTypes": ["Ingress"],
                    "ingress": [
                        {
                            "from": [
                                {
                                    "namespaceSelector": {
                                        "matchLabels": {"kubernetes.io/metadata.name": "kube-system"}
                                    },
                                    "podSelector": {"matchLabels": {"rsName": "ama-metrics"}},
                                },
                                {
                                    "namespaceSelector": {
                                        "matchLabels": {"kubernetes.io/metadata.name": "kube-system"}
                                    },
                                    "podSelector": {"matchLabels": {"dsName": "ama-metrics-node"}},
                                },
                            ],
                            "ports": [
                                {"protocol": "TCP", "port": p} for p in (8000, 3001, 3002, 3003)
                            ],
                        }
                    ],
                },
            },
            indent=2,
        ),
        json.dumps(
            {
                "apiVersion": "networking.k8s.io/v1",
                "kind": "NetworkPolicy",
                "metadata": {"name": "azure-telemetry-egress", "namespace": "app"},
                "spec": {
                    "podSelector": {
                        "matchExpressions": [
                            {"key": "app", "operator": "In", "values": list(BACKENDS)},
                        ]
                    },
                    "policyTypes": ["Egress"],
                    "egress": [
                        {
                            "to": [
                                {
                                    "ipBlock": {
                                        "cidr": "0.0.0.0/0",
                                        "except": ["10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16"],
                                    }
                                }
                            ],
                            "ports": [{"protocol": "TCP", "port": 443}],
                        }
                    ],
                },
            },
            indent=2,
        ),
    ])
    (overlay / "azure-observability-netpol.yaml").write_text(netpols + "\n")
    return ["service-accounts.yaml", "pod-monitor.yaml", "azure-observability-netpol.yaml"]


def make_overlay(base, references, include_pull_secret=True, extra_resources=None, aks_observability=False):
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
    if aks_observability:
        for svc in BACKENDS:
            patches.append(
                patch({"kind": "Deployment", "name": svc}, [
                    {
                        "op": "add",
                        "path": "/spec/template/metadata/labels/azure.workload.identity~1use",
                        "value": "true",
                    },
                    {"op": "add", "path": "/spec/template/spec/serviceAccountName", "value": svc},
                    {
                        "op": "add",
                        "path": "/spec/template/spec/containers/0/env/-",
                        "value": {"name": "OTEL_SERVICE_NAME", "value": svc},
                    },
                    {
                        "op": "add",
                        "path": "/spec/template/spec/containers/0/env/-",
                        "value": {
                            "name": "APPLICATIONINSIGHTS_CONNECTION_STRING",
                            "valueFrom": {
                                "secretKeyRef": {"name": "azure-telemetry", "key": "connection-string"}
                            },
                        },
                    },
                ])
            )
    else:
        patches.append(
            patch({"kind": "Deployment", "name": "api-gateway|inventory-service|order-service|user-service"}, [
                {"op": "add", "path": "/spec/template/spec/containers/0/env/-", "value": {
                    "name": "OTEL_SDK_DISABLED", "value": "true",
                }},
            ])
        )
    patches.extend([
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
        resources=["../../base"] + (extra_resources or []),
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
    parser.add_argument(
        "--aks-telemetry-identities",
        help="JSON mapping of backend service name to Azure Workload Identity client ID",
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
        overlay = app / "overlays/dev"
        overlay.mkdir(parents=True, exist_ok=True)
        extra_resources = []
        aks_observability = False
        if args.aks_telemetry_identities:
            identities = json.loads(args.aks_telemetry_identities)
            if set(identities) != set(BACKENDS):
                raise ValueError("Provide Workload Identity client IDs for all four backends")
            extra_resources = write_aks_observability_resources(overlay, identities)
            aks_observability = True
        rendered = make_overlay(
            base,
            references,
            include_pull_secret=not args.no_pull_secret,
            extra_resources=extra_resources,
            aks_observability=aks_observability,
        )
        with TemporaryDirectory(dir=overlay) as temp:
            staged = Path(temp) / "kustomization.yaml"
            staged.write_text(json.dumps(rendered, indent=2) + "\n")
            staged.replace(overlay / staged.name)
    except (OSError, ValueError) as error:
        parser.exit(1, f"{error}\n")
    print(overlay / "kustomization.yaml")


if __name__ == "__main__":
    main()
