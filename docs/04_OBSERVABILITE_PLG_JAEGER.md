# Partie 4 : Observabilité Totale (Stack PLG + Jaeger Tracing)
**Référence Rapport INPT :** Chapitre 2 — Sections 2.3.1 et 2.3.2 (Pages 27 à 37, Listing 2.5, Figures 2.11 à 2.17) & Chapitre 3 (Pages 35-36)

---

## 1. Ce qu'il faut faire d'après le rapport INPT

### A. Les 3 Piliers de l'Observabilité (Section 2.3.1, Page 27)
* **Métriques (Metrics) :** Mesures numériques chronologiques collectées par **Prometheus** (ex: `http_requests_total`, latence, utilisation CPU/mémoire des nœuds et pods).
* **Logs :** Enregistrements textuels horodatés capturés par **Promtail** (DaemonSet sur chaque nœud K8s) et centralisés dans **Loki**.
* **Traces :** Suivi distribué du cheminement d'une requête HTTP à travers la chaîne de microservices via **Jaeger** et **OpenTelemetry**.
* **Grafana :** Panneau de contrôle unique centralisant la visualisation des trois piliers.

### B. Déploiement via Helm (Section 2.3.1, Page 27)
1. **Ajout des dépôts Helm officiels :**
   ```bash
   helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
   helm repo add grafana https://grafana.github.io/helm-charts
   helm repo add jaegertracing https://jaegertracing.github.io/helm-charts
   helm repo update
   ```
2. **Installation ordonnée par namespace isolé :**
   * **Prometheus Stack :**
     ```bash
     helm install prometheus prometheus-community/kube-prometheus-stack --namespace monitoring
     ```
   * **Loki :**
     ```bash
     helm install loki grafana/loki -f values.yaml --namespace logging
     ```
   * **Promtail :**
     ```bash
     helm upgrade --install promtail grafana/promtail --values values1.yaml --namespace logging
     ```
   * **Jaeger All-in-One :**
     ```bash
     helm install jaeger jaegertracing/jaeger-all-in-one --namespace tracing
     ```
   * **Grafana :**
     ```bash
     helm install grafana grafana/grafana --namespace monitoring
     ```

### C. Configuration Cruciale de Promtail (Listing 2.5, Page 30)
* Le rapport met en évidence un piège critique : par défaut, Promtail ne collecte pas les logs des nouveaux namespaces sans configuration explicite.
* **Paramètres essentiels dans `values-promtail.yaml` :**
  ```yaml
  config:
    clients:
      - url: http://loki-gateway.logging.svc.cluster.local:80/loki/api/v1/push
        tenant_id: 1

    scrape_configs:
      - job_name: kubernetes-pods
        kubernetes_sd_configs:
          - role: pod
            namespaces:
              names:
                - "sre-lab"
                - "logging"
        pipeline_stages:
          - docker: {}
        relabel_configs:
          - source_labels: [__meta_kubernetes_pod_node_name]
            target_label: __host__
          - action: replace
            source_labels: [__meta_kubernetes_pod_name]
            target_label: pod
          - action: replace
            source_labels: [__meta_kubernetes_namespace]
            target_label: namespace
          - action: replace
            source_labels: [__meta_kubernetes_container_name]
            target_label: container
          - action: labelmap
            regex: __meta_kubernetes_pod_label_(.+)
  ```

### D. Interconnexion des Data Sources dans Grafana (Figure 2.11, Page 28)
* Configuration des sources de données avec les adresses DNS Kubernetes internes :
  * **Prometheus :** `http://prometheus-server.monitoring.svc.cluster.local:80` (ou service kube-stack).
  * **Alertmanager :** `http://prometheus-alertmanager.monitoring.svc.cluster.local:9093`.
  * **Jaeger :** `http://jaeger-all-in-one.tracing.svc.cluster.local:16686`.
  * **Loki :** `http://loki-gateway.logging.svc.cluster.local:80` avec le header d'authentification multi-tenant `X-Scope-OrgID: 1`.

### E. Retours d'Expérience et Pièges Résolus (Chapitre 3, Pages 35-36)
1. **Loki "No Data" :** Résolu en déployant Promtail avec le `tenant_id: 1` correspondant au header Loki et en ajoutant le namespace `sre-lab` dans les cibles de scraping.
2. **Incompatibilité de Protocole Jaeger :** Conflit entre l'ancien protocole Thrift (port `14268`) et le standard moderne OpenTelemetry OTLP gRPC/HTTP (ports `4317`/`4318`).
3. **Bug NPM OpenTelemetry :** L'erreur `Resource is not a constructor` liée aux versions obsolètes de packages `@opentelemetry/resources` corrigée en unifiant les packages OTel.
4. **Cache d'images Minikube :** L'utilisation initiale du tag `:latest` laissait les pods sur d'anciennes versions sans traçage. Résolu par l'imposition de tags immuables via `Build.BuildId`.

---

## 2. Ce que nous allons faire qui matche notre démarche

1. **Fichiers Helm déclaratifs prêts à déployer :**
   * Structure organisée dans `helm/` :
     ```
     helm/
     ├── values-loki.yaml             # Single-binary / Microservices config avec tenant_id: 1
     ├── values-promtail.yaml         # Reproduction exacte du Listing 2.5
     ├── values-prometheus-stack.yaml # Désactivation Grafana doublon, activation ServiceMonitors
     └── datasources-provisioning.yaml# Injection automatique des 4 sources dans Grafana
     ```
2. **Instrumentation Node.js propre et prête :**
   * Nos microservices possèdent déjà `tracing.js` préchargé (`node -r ./tracing.js`).
   * Compatibilité double assurée : export vers Jaeger via endpoint paramétrable par variable d'environnement `OTEL_EXPORTER_JAEGER_ENDPOINT`.
3. **Génération de charge continue :**
   * Le script `./test-flow.sh` et le bouton "Traffic Generator" de notre frontend Apple Dark Mode permettent de saturer les compteurs Prometheus et de générer des traces riches dans Jaeger en continu.

---

## 3. Ce que nous allons ajouter pour améliorer le projet (Valeur Carrière / DevSecOps)

| Amélioration | Pourquoi c'est supérieur au rapport | Impact Recruteur / Entreprise |
| :--- | :--- | :--- |
| **Corrélation Traces <-> Logs (TraceID Injection)** | Dans le rapport, logs et traces sont séparés dans deux onglets. Nous injectons automatiquement le `trace_id` dans chaque log JSON généré. Dans Grafana, un bouton **"Explore Trace"** apparaît directement sur chaque log d'erreur ! | **Efficacité Opérationnelle SRE :** Réduction drastique du MTTR (*Mean Time To Resolution*) lors des incidents de production. |
| **OpenTelemetry Collector unifié** | Le rapport connecte directement les services à Jaeger. La norme industrielle actuelle consiste à insérer l'OTel Collector comme agent intermédiaire (filtrage, batching, masking de PII). | **Architecture Cloud-Native :** Standard CNCF moderne adopté par 100% des entreprises du CAC40 et FAANG. |
| **Format de Logs JSON structuré (Pino / Winston)** | Le rapport utilise des `console.log()` simples en chaîne de caractères. Nous structurons les logs en JSON : `{"level":"info","service":"order-service","orderId":"ord-123","duration_ms":42}`. | **Indexation Promtail / Loki haute performance :** Permet des requêtes LogQL avancées (`| json | duration_ms > 100`). |
| **ServiceMonitor CRD au lieu des annotations pod** | L'opérateur Prometheus de CoreOS recommande les `ServiceMonitor` plutôt que les annotations `prometheus.io/scrape` pour un contrôle fin des métriques au niveau cluster. | **Best Practice Kubernetes SRE :** Évite les pertes de métriques lors des redémarrages de pods. |
