# Partie 2 : Déploiement Kubernetes & Isolation par Namespaces
**Référence Rapport INPT :** Chapitre 2 — Sections 2.2.1 et 2.2.2 (Pages 20 à 23)

---

## 1. Ce qu'il faut faire d'après le rapport INPT

### A. Segmentation par Namespaces (Section 2.2.1, Page 20)
* Éviter de déployer dans le namespace `default`.
* Créer **5 namespaces isolés** :
  1. `sre-lab` : Pour l'application e-commerce supervisée (Gateway, Order, Inventory, User, Frontend).
  2. `argocd` : Réservé à l'opérateur GitOps Argo CD.
  3. `monitoring` : Pour Prometheus, Alertmanager, Node-Exporter.
  4. `logging` : Pour Loki et Promtail.
  5. `tracing` : Pour l'instance Jaeger all-in-one.
* Commande : `kubectl create namespace <nom>`

### B. Conception des Manifestes Kubernetes Déclaratifs (Section 2.2.2, Pages 20-23)
Pour chaque microservice, définir deux objets Kubernetes essentiels dans un dossier `k8s/` :
1. **`Deployment` (Listing 2.1) :**
   * Spécifie le nombre de répliques (ex: `replicas: 1`).
   * Image Docker versionnée (ex: `zakaryab2003/fsdevopsapi:71`).
   * **Annotations de Scraping Prometheus :**
     ```yaml
     metadata:
       annotations:
         prometheus.io/scrape: 'true'
         prometheus.io/path: '/metrics'
         prometheus.io/port: '8000'
     ```
   * **Sondes de Santé (Liveness / Readiness Probes) :**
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
   * **Variables d'environnement inter-services :**
     * Format FQDN Kubernetes : `http://<service-name>.<namespace>.svc.cluster.local:<port>`
     * Exemple : `ORDER_SERVICE_URL="http://order-service-svc.sre-lab:3001"`
     * Jaeger traces : `OTEL_EXPORTER_JAEGER_ENDPOINT="http://jaeger-all-in-one.tracing.svc.cluster.local:14268/api/traces"`
   * **Quotas de ressources (Requests & Limits) :**
     * Requests : `memory: "128Mi"`, `cpu: "250m"`
     * Limits : `memory: "256Mi"`, `cpu: "500m"`
2. **`Service` (Listing 2.2) :**
   * Services internes (`user-service-svc`, `order-service-svc`, `inventory-service-svc`) : type `ClusterIP` (inaccessibles depuis l'extérieur du cluster).
   * Service point d'entrée (`api-gateway-svc`) : type `NodePort` (ex : `nodePort: 30007`) ou `LoadBalancer`.
   * Service Web (`frontend-svc`) : type `NodePort` (ex : `nodePort: 30000`) ou `LoadBalancer`.

---

## 2. Ce que nous allons faire qui matche notre démarche

1. **Création d'un dossier `k8s/` structuré :**
   ```
   k8s/
   ├── 00-namespaces.yaml               # Définition déclarative des 5 namespaces
   ├── api-gateway-deployment.yaml      # Déploiement + Service NodePort
   ├── order-service-deployment.yaml    # Déploiement + Service ClusterIP
   ├── inventory-service-deployment.yaml# Déploiement + Service ClusterIP
   ├── user-service-deployment.yaml     # Déploiement + Service ClusterIP
   └── frontend-deployment.yaml         # Déploiement + Service NodePort
   ```
2. **Utilisation d'un fichier déclaratif pour les namespaces :**
   Plutôt que des commandes `kubectl create namespace` manuelles éphémères, utiliser un manifeste déclaratif `00-namespaces.yaml` compatible GitOps.
3. **Paramétrage des probes sur `/healthz` :**
   Directement reliées aux endpoints `/healthz` que nous avons validés en local dans la Partie 1.
4. **Communication DNS interne Kubernetes :**
   Configuration de `app-network` via CoreDNS K8s :
   * `http://order-service-svc.sre-lab.svc.cluster.local:3001`
   * `http://inventory-service-svc.sre-lab.svc.cluster.local:3002`
   * `http://user-service-svc.sre-lab.svc.cluster.local:3003`

---

## 3. Ce que nous allons ajouter pour améliorer le projet (Valeur Carrière / DevSecOps)

| Amélioration | Pourquoi c'est supérieur au rapport | Impact Recruteur / Entreprise |
| :--- | :--- | :--- |
| **Kustomize ou Helm pour les Manifestes** | Le rapport utilise des fichiers YAML bruts avec des `sed -i` fragiles. Kustomize permet de gérer des environnements (`dev`, `staging`, `prod`) proprement. | **Standard de l'Industrie :** Évite les erreurs de script shell lors des mises à jour d'images. |
| **SecurityContext Kubernetes** | Définir dans chaque pod : `runAsNonRoot: true`, `readOnlyRootFilesystem: false`, `allowPrivilegeEscalation: false`. | **DevSecOps Hardening :** Conforme aux benchmarks de sécurité CIS Kubernetes. |
| **NetworkPolicies (Zero-Trust Réseau)** | Dans le rapport, n'importe quel pod peut contacter n'importe quel pod. Une `NetworkPolicy` interdit l'accès direct aux bases/services internes sauf depuis la Gateway. | **Sécurité Défensive :** Démontre une maîtrise de la segmentation réseau cloud-native avancée. |
| **Horizontal Pod Autoscaler (HPA)** | Ajouter un HPA basé sur l'utilisation CPU (`> 70%`) ou le taux de requêtes Prometheus (`http_requests_total`). | **Scalabilité SRE :** Montre comment Kubernetes absorbe automatiquement les pics de charge réels. |
