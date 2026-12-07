# Microservices DevSecOps & Observability (Local + Azure AKS)

End-to-end **DevSecOps, GitOps, and Observability** platform running a 5-service microservices application across **two coexisting environments** from the same codebase and CI/CD pipeline:

* **Local**: Docker Compose for fast validation, and Minikube with Argo CD, Pod Security `restricted`, Calico `NetworkPolicy`, and Prometheus / Loki / Alloy / Grafana / Jaeger.
* **Azure Cloud**: Terraform-provisioned **AKS** (Azure CNI Overlay + Cilium), **Azure Container Registry (ACR)**, **Argo CD** GitOps via a dedicated state repository, **Azure Workload Identity**, **Managed Prometheus**, **Container Insights (`ContainerLogV2`)**, and **Application Insights**.

---

## Architecture

![Azure AKS DevSecOps Architecture](assets/azure-aks-architecture.jpg)

```text
services/ (frontend Nginx -> api-gateway -> user-service / order-service -> inventory-service)
   │
   ├── Local (TARGET_REGISTRY=dockerhub)
   │     ├── docker-compose.yml       -> http://localhost:4000
   │     └── k8s/                     -> Minikube + Argo CD + Prometheus/Loki/Grafana/Jaeger
   │
   └── Azure (TARGET_REGISTRY=acr)
         └── Jenkinsfile -> npm audit -> docker build -> Compose smoke test -> Trivy gate
                         -> ACR push (@sha256 digest) -> PR in GitOps repo -> Argo CD -> AKS
```

---

## Repository Structure

| Path | Role |
| --- | --- |
| [`services/`](services/) | Source code, lockfiles, hybrid `tracing.js`, and hardened non-root Dockerfiles for all 5 services |
| [`docker-compose.yml`](docker-compose.yml) | Local multi-container stack (`frontend` on `:4000`, `api-gateway` on `:8000`) |
| [`k8s/`](k8s/) | Local Kubernetes manifests (`app`, `argocd`, `security`, `observability`) and base manifests for Azure |
| [`Jenkinsfile`](Jenkinsfile) | Unified CI/CD pipeline (`dockerhub` for local, `acr` for Azure) |
| [`infra/aks-lite/`](infra/aks-lite/) | Lightweight AKS + ACR Basic + Azure Monitor / App Insights Terraform (fits 4-vCPU quotas) |
| [`infra/k3s-dev/`](infra/k3s-dev/) | Alternative single-VM K3s + ACR Basic Terraform configuration |
| [`infra/envs/dev/`](infra/envs/dev/), [`infra/bootstrap/`](infra/bootstrap/) | Enterprise private AKS + Bastion + Key Vault + Jenkins VMs Terraform reference |
| [`gitops/aks/`](gitops/aks/), [`gitops/k3s/`](gitops/k3s/) | Namespace (`restricted` Pod Security) and Argo CD `AppProject` / `Application` bootstrap |
| [`scripts/`](scripts/) | End-to-end order flow test, Compose CI smoke test, Kustomize GitOps generator, and VM quota helper |

---

## Quick Start — Local

### 1. Docker Compose
```bash
docker compose up -d --build
bash scripts/check-order-flow.sh http://localhost:4000
```
Open `http://localhost:4000` in your browser (`POST /api/orders` returns `HTTP 201` and decrements in-memory inventory).

### 2. Local Kubernetes (Minikube)
* Apply namespaces, workloads, Argo CD manifests, and observability stack from [`k8s/`](k8s/).
* When `APPLICATIONINSIGHTS_CONNECTION_STRING` is unset and `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` is set, all 4 Node.js backends automatically export W3C traces to **Jaeger** via OTLP.

---

## Quick Start — Azure (AKS + ACR + Argo CD + Azure Monitor)

### 1. Provision Infrastructure
```bash
cp infra/aks-lite/terraform.tfvars.example infra/aks-lite/terraform.tfvars
# Edit subscription_id, location, suffix, authorized_ip_ranges, alert_email
terraform -chdir=infra/aks-lite init
terraform -chdir=infra/aks-lite plan -out=aks-lite.tfplan
terraform -chdir=infra/aks-lite apply aks-lite.tfplan
```

### 2. Connect `kubectl` & Bootstrap Argo CD
```bash
az aks get-credentials \
  --resource-group "$(terraform -chdir=infra/aks-lite output -raw resource_group_name)" \
  --name "$(terraform -chdir=infra/aks-lite output -raw aks_name)"
kubelogin convert-kubeconfig -l azurecli

kubectl apply -f gitops/aks/namespace.yaml
helm repo add argo https://argoproj.github.io/argo-helm && helm repo update argo
helm upgrade --install argocd argo/argo-cd --namespace argocd --create-namespace --wait
```

### 3. Configure Secrets (Out of Git) & GitOps Repo
* Create a private GitHub repository for desired state, add a read-only SSH deploy key to Argo CD (`argocd` namespace secret `microservices-gitops`), and apply [`gitops/aks/argocd.yaml`](gitops/aks/argocd.yaml).
* Store the Application Insights connection string in the `app` namespace secret `azure-telemetry` (`connection-string` key).
* Run the Jenkins Multibranch Pipeline from `main` with `TARGET_REGISTRY=acr`, `SERVICE_NAME=all`, `RUN_TRIVY_SCAN=true`, `PUSH_IMAGE=true`, `UPDATE_GITOPS=true`.

### 4. Verify Application & Cost Control
```bash
kubectl -n app port-forward svc/frontend-svc 8080:80
bash scripts/check-order-flow.sh http://127.0.0.1:8080

# Pause AKS compute between sessions
az aks stop --resource-group msapp-aks-ynj05dev-rg --name msapp-aks-ynj05dev-cluster

# Destroy all Azure resources when done
terraform -chdir=infra/aks-lite plan -destroy -out=destroy.tfplan
terraform -chdir=infra/aks-lite apply destroy.tfplan
```

---

## Security & Observability Highlights

* **Container Hardening**: Pinned Alpine base digests, `npm` & `npx` stripped from runtime images, non-root UIDs, `readOnlyRootFilesystem: true`, `allowPrivilegeEscalation: false`, `capabilities.drop: ["ALL"]`, `RuntimeDefault` seccomp.
* **CI/CD Gates**: `npm audit --omit=dev --audit-level=high`, isolated Compose integration smoke test before push, blocking **Trivy** `HIGH,CRITICAL` scan, and immutable `@sha256:...` digest promotion via PR.
* **Cluster & Cloud Security**: Pod Security `restricted` admission, Cilium `default-deny` + explicit `NetworkPolicy` isolation, AKS `AcrPull` via kubelet Managed Identity, scoped `jenkins-push` ACR token, and Entra-only Application Insights ingestion (`local_authentication_enabled = false`) via **Workload Identity**.
* **Hybrid Observability**: Conditional `tracing.js` supports OTLP/Jaeger locally and `@azure/monitor-opentelemetry` in Azure with full W3C trace correlation (`api-gateway` → `order-service` → `inventory-service`), Prometheus `/metrics` scraping, `ContainerLogV2` logs, and Prometheus alert rules.
