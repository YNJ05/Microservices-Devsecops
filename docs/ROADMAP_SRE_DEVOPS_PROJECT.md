# 🚀 Feuille de Route Complète (Roadmap) & Guide SRE / DevSecOps
**Basé sur le Rapport Technique de l'INPT :**  
*« Cycle de vie DevOps complet : Intégration, Déploiement GitOps et Observabilité totale d'une application microservices »*  
*(Auteurs: Zakarya Belaid, Adil El Hihi — Sous la direction de Hassan El Farssi)*

---

## 📌 Résumé Exécutif & Statut Actuel

Nous avons restructuré et aligné la totalité du socle applicatif et conteneurisé jusqu'à la **Section 2.1 (Validation locale Docker Compose & Instrumentation Observabilité)**. Les 5 microservices communiquent selon l'architecture du rapport, exposent les endpoints d'observabilité indispensables (`/healthz` et `/metrics`), et sont prêts pour le saut vers Kubernetes et GitOps.

```mermaid
graph TD
    User["👤 Utilisateur / Navigateur"] -->|Port 4000:80| Frontend["🌐 Frontend (Nginx Alpine)"]
    Frontend -->|Reverse Proxy /api/| Gateway["⚡ API Gateway (Express :8000)"]
    
    subgraph "Réseau Privé Virtuel (app-network)"
        Gateway -->|HTTP :3003| UserService["👥 User Service (:3003)"]
        Gateway -->|HTTP :3001| OrderService["📦 Order Service (:3001)"]
        Gateway -->|HTTP :3002| InventoryService["📊 Inventory Service (:3002)"]
        OrderService -->|HTTP :3002 /reserve| InventoryService
    end

    subgraph "Endpoints Observabilité (Natif)"
        Gateway -.->|GET /healthz| ProbeGateway["200 OK (Liveness Probe)"]
        Gateway -.->|GET /metrics| PromGateway["Prometheus prom-client Scrape"]
        Gateway -.->|node -r ./tracing.js| JaegerGateway["OpenTelemetry / Jaeger"]
    end
```

---

## 🛠️ Partie 1 : Ajustements Clés Réalisés dans la Section 2.1 (Docker Compose)

Pour passer d'un simple code "étudiant" à un projet **Production-Ready & Haute Valeur Ajoutée (DevSecOps / SRE)**, voici exactement les ajustements techniques apportés :

### 1. Normalisation Stricte de l'Architecture & des Ports
* **API Gateway :** Déplacée sur le port **8000** (exposé en `8000:8000`), servant de point d'entrée unique.
* **Services Métier Privés :**
  * `order-service` : Port interne **3001**
  * `inventory-service` : Port interne **3002**
  * `user-service` : Port interne **3003**
* **Isolation Réseau :** Contrairement aux setups basiques où tous les ports sont ouverts au public (`ports:` partout), seuls le **Frontend (4000)** et la **Gateway (8000)** sont exposés. Les services internes ne communiquent qu'à travers le bridge virtuel isolé `app-network`.

### 2. Standardisation des Endpoints SRE (Figure 2.5, 2.6 & 2.7)
* **`/healthz` (Sonde de Liveness & Readiness) :**  
  * Conforme à la page 17 du document : répond avec un HTTP `200 OK` et le corps `'OK'`.
  * Utilisé par Kubernetes pour redémarrer automatiquement les pods en cas de défaillance.
* **`/metrics` (Collecte Prometheus via `prom-client`) :**  
  * Initialisation du registre Prometheus natif (`client.Registry`).
  * Métriques de performance système (`process_cpu_user_seconds_total`, `process_resident_memory_bytes`, open FDs).
  * Métrique applicative clé : Counter `http_requests_total` avec labels dimensionnels `[service, method, route, status_code]`.
  * Métrique métier `orders_total` (Order Service) et Gauge `inventory_stock_level_total` (Inventory Service).

### 3. Préparation au Traçage Distribué OpenTelemetry / Jaeger
* Ajout de `tracing.js` dans chaque service avec préchargement via le flag Node.js :  
  `node -r ./tracing.js src/index.js` (Figure 2.2).
* Variables d'environnement standardisées :
  * `OTEL_SERVICE_NAME`
  * `OTEL_EXPORTER_JAEGER_ENDPOINT`
* Ce mécanisme évite le piège documenté à la page 35 du rapport (*"Incompatibilité de protocole OTLP vs Thrift et dépendances manquantes"*).

### 4. Durcissement Sécurité des Conteneurs (DevSecOps)
* **Principe du Moindre Privilège :** Exécution sous un utilisateur non-root (`USER node` au lieu de `root`).
* **Images minimales :** Utilisation de `node:20-alpine` et `nginx:alpine` pour réduire la surface d'attaque CVE.
* **`npm ci --only=production` :** Builds reproductibles sans dépendances de développement inutiles.
* **Healthchecks Docker natifs intégrés :** Surveillance continue de la santé de chaque conteneur.

---

## 🗺️ Partie 2 : Roadmap Détaillée — Étape par Étape

Voici le plan d'action structuré pour exécuter les sections suivantes du rapport :

```mermaid
flowchart LR
    Phase1["1. Docker & Compose (Fait)"] --> Phase2["2. Kubernetes & Namespaces"]
    Phase2 --> Phase3["3. CI/CD GitOps (Azure DevOps / GitHub + Argo CD)"]
    Phase3 --> Phase4["4. Stack Observabilité (PLG + Jaeger Helm)"]
    Phase4 --> Phase5["5. Dashboards Grafana & Alertes Slack"]
    Phase5 --> Phase6["6. Bonus Carrière & DevSecOps Avancé"]
```

---

### Étape 2.2 : Préparation de Kubernetes & Isolation par Namespaces
> **Objectif du rapport (Page 20-23) :** Déployer l'application sur un cluster local (Minikube ou K3s/Kind) avec une segmentation réseau par namespaces.

* [ ] **2.2.1 Création des Namespaces Kubernetes :**
  ```bash
  kubectl create namespace sre-lab     # Pour nos 5 microservices
  kubectl create namespace argocd      # Pour le moteur GitOps
  kubectl create namespace monitoring  # Pour Prometheus, Grafana, Alertmanager
  kubectl create namespace logging     # Pour Loki et Promtail
  kubectl create namespace tracing     # Pour Jaeger all-in-one
  ```
* [ ] **2.2.2 Écriture des Manifestes Déclaratifs (`k8s/`) :**
  * Pour chaque service : Un fichier `Deployment` et un `Service` (ClusterIP pour l'interne, NodePort/LoadBalancer pour la Gateway et le Frontend).
  * **Annotations Prometheus :**
    ```yaml
    annotations:
      prometheus.io/scrape: 'true'
      prometheus.io/path: '/metrics'
      prometheus.io/port: '8000'
    ```
  * **Sondes de Santé K8s :**
    ```yaml
    livenessProbe:
      httpGet:
        path: /healthz
        port: 8000
      initialDelaySeconds: 30
      periodSeconds: 10
    readinessProbe:
      httpGet:
        path: /healthz
        port: 8000
      initialDelaySeconds: 15
      periodSeconds: 5
    ```
  * **Ressources Limits & Requests (CPU/RAM) :** Indispensables pour le bon fonctionnement de l'auto-scaling et la prédiction de charge.

---

### Étape 2.3 : Mise en place de la Boucle GitOps (CI/CD)
> **Objectif du rapport (Page 22-27) :** Automatiser le build des conteneurs, le taggage d'image unique et la synchronisation automatique dans Kubernetes via Argo CD.

* [ ] **2.3.1 Pipeline CI (Azure DevOps Pipelines ou GitHub Actions) :**
  * **Déclenchement ciblé :** La pipeline ne se déclenche que si un microservice change (ex : `paths: include: - api-gateway/*`).
  * **Job 1 (Build & Push) :** Construction de l'image Docker, taggage avec le numéro de commit ou BuildId (`$(Build.BuildId)`), et publication sur Docker Hub ou GitHub Container Registry (GHCR).
  * **Job 2 (Update Manifest in Git) :** Exécution du script `UpdateK8sManifests.sh` qui met à jour le tag de l'image dans le fichier YAML de déploiement et effectue un `git commit` & `git push` sur la branche principale.
* [ ] **2.3.2 Déploiement et Configuration d'Argo CD :**
  * Installation via le manifeste officiel :
    ```bash
    kubectl apply -n argocd -f https://raw.githubusercontent.com/argoproj/argo-cd/stable/manifests/install.yaml
    ```
  * Création de l'application Argo CD pointant vers le dépôt Git (dossier `k8s/`) et le namespace cible `sre-lab`.
  * Activation de la politique `Automated Sync` (Figure 2.10) pour garantir le principe "Git as Single Source of Truth".

---

### Étape 2.4 : Déploiement de la Stack d'Observabilité (Helm Charts)
> **Objectif du rapport (Page 27-31) :** Les "3 Piliers de l'Observabilité" (Métriques, Logs, Traces) réunis dans Grafana.

* [ ] **2.4.1 Installation avec Helm :**
  * **kube-prometheus-stack** (Prometheus Operator, Alertmanager, Node Exporter) :
    ```bash
    helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
    helm install prometheus prometheus-community/kube-prometheus-stack -n monitoring
    ```
  * **Loki & Promtail (Logging) :**
    * Configurer `values.yaml` pour activer `tenant_id: 1` et filtrer les pods des namespaces `sre-lab` et `logging`.
  * **Jaeger All-In-One (Distributed Tracing) :**
    ```bash
    helm repo add jaegertracing https://jaegertracing.github.io/helm-charts
    helm install jaeger jaegertracing/jaeger-all-in-one -n tracing
    ```
* [ ] **2.4.2 Configuration des Data Sources dans Grafana (Figure 2.11) :**
  * Prometheus : `http://prometheus-server.monitoring.svc.cluster.local:80`
  * Alertmanager : `http://prometheus-alertmanager.monitoring.svc.cluster.local:9093`
  * Jaeger : `http://jaeger-all-in-one.tracing.svc.cluster.local:16686`
  * Loki : `http://loki-gateway.logging.svc.cluster.local:80`

---

### Étape 2.5 : Tableaux de Bord Grafana & Alertes Proactives
> **Objectif du rapport (Page 31-35) :** Visualiser la santé applicative et notifier instantanément l'équipe SRE sur Slack en cas d'incident.

* [ ] **2.5.1 Dashboards Hybrides :**
  * **Dashboard Infrastructure :** "Kubernetes All-in-One" (CPU/Mémoire nodes et pods).
  * **Dashboard Applicatif Personnalisé (JSON) :**
    * Taux de requêtes par seconde (RPS) : `rate(http_requests_total[1m])`
    * Latence p95 / p99 : `histogram_quantile(0.95, sum(rate(http_request_duration_seconds_bucket[1m])) by (le))`
    * Commandes passées : `sum(orders_total)`
    * Niveaux des stocks : `inventory_stock_level_total`
* [ ] **2.5.2 Alertmanager & Notification Slack :**
  * **Règle d'alerte :** `Service Down` : déclenchée si `up{namespace="sre-lab"} < 1` pendant plus de 1 minute.
  * **Contact Point :** Webhook Slack pointant vers le canal `#all-monitoring`.
  * **Test de chaos / simulation de panne :** Réduire l'API Gateway à 0 réplique (`kubectl scale deployment api-gateway-deploy --replicas=0 -n sre-lab`) et vérifier la réception de l'alerte sur Slack (Figure 2.19).

---

## 💼 Partie 3 : Comment Rendre ce Projet Ultra-Rentable pour votre Carrière

Voici les compléments à haute valeur ajoutée ("Career Boosters") à intégrer pour faire sortir votre profil du lot lors des entretiens SRE / Cloud / DevSecOps :

### 1. Sécurité DevSecOps "Shift-Left" (Le Différenciateur Majeur)
* **Scan de vulnérabilités conteneurs :** Intégrez **Trivy** dans votre CI pour bloquer le build si une faille `CRITICAL` ou `HIGH` est détectée.
* **Scan de Secrets :** Ajoutez **Gitleaks** pour empêcher tout commit accidentel de tokens ou clés d'API.
* **Sécurité Kubernetes (Admission Controller) :** Ajoutez une règle **Kyverno** ou **Trivy Operator** interdisant les pods avec `privileged: true` ou sans limites CPU/RAM définies.

### 2. SRE Formel : Définition de SLI / SLO
* Dans votre rapport et sur votre CV, ne dites pas seulement *"j'ai mis des métriques"*, mais :
  * **SLI (Service Level Indicator) :** Pourcentage de requêtes API Gateway avec un temps de réponse < 250ms et un code retour 2xx/3xx.
  * **SLO (Service Level Objective) :** 99.5% des requêtes sur 30 jours respectent le SLI.
  * **Error Budget Alerting :** Alerter Alertmanager quand 20% du budget d'erreur est consommé en 1 heure (Burn Rate Alerting).

### 3. Tests de Charge Automatisés avec K6
* Utiliser un script **K6** pour simuler 100 à 500 utilisateurs concurrents.
* Observer en direct dans Grafana les courbes de latence p95 grimper et les traces distribuées s'accumuler dans Jaeger.

### 4. Comment Valoriser ce Projet sur votre CV et LinkedIn
Ajoutez une entrée percutante :

> **Ingénieur DevSecOps & SRE (Projet de Référence)**  
> *Plateforme Microservices Résiliente avec GitOps & Observabilité Totale*  
> - **Architecture & Conteneurisation :** Conception de 5 microservices conteneurisés sous Docker non-root, orchestrés sur Kubernetes avec isolation par Namespaces.
> - **GitOps & CI/CD :** Pipeline automatisé (CI: tests & build d'images uniques, CD: réconciliation déclarative continue avec Argo CD).
> - **Observabilité Complète (3 Piliers) :** Instrumentation applicative OpenTelemetry & Prometheus `prom-client` ; centralisation logs avec Loki/Promtail et traçage distribué Jaeger sous Grafana unifié.
> - **Proactivité SRE :** Chaîne d'alertage Alertmanager intégrée à Slack avec gestion des SLO/SLI et détection de pannes en temps réel.
