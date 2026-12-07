# 11 — Observabilité Azure

## 1. Relier les trois signaux

| Signal | Destination | Configuration à livrer |
| --- | --- | --- |
| Métriques | Azure Monitor Workspace et Managed Prometheus | Add-on AKS, `PodMonitor` pour les quatre backends, accès de lecture et dashboards |
| Logs | Container Insights et Log Analytics | Collecte stdout/stderr avec `ContainerLogV2`, périmètre des namespaces et rétention définis |
| Traces | Application Insights relié à Log Analytics | Instrumentation OpenTelemetry dans les backends, identité de workload et propagation W3C |
| Alertes | Azure Monitor et Action Group | Règles Prometheus ou Logs et destinataires de test |

Active les add-ons et garde leurs ressources Azure sous la responsabilité de Terraform. Dans l’overlay GitOps, versionne le scraping et les paramètres applicatifs. Les services de télémétrie utilisent leurs endpoints Azure authentifiés. Si l’ingestion doit rester sur le réseau privé, cadre séparément Azure Monitor Private Link Scope et les endpoints de Managed Prometheus. [Monitoring AKS](https://learn.microsoft.com/en-us/azure/azure-monitor/containers/kubernetes-monitoring-enable)

## 2. Scraper les quatre backends

Nomme `http` le port conteneur des quatre Deployments. Les métriques passent sur `/metrics`. Ajoute un objet comme celui-ci à l’overlay `dev` et autorise ce type de ressource dans l’AppProject si le monitor est géré par l’application.

```yaml
apiVersion: azmonitoring.coreos.com/v1
kind: PodMonitor
metadata:
  name: microservices
  namespace: app
spec:
  labelLimit: 63
  labelNameLengthLimit: 511
  labelValueLengthLimit: 1023
  selector:
    matchExpressions:
      - key: app
        operator: In
        values: [api-gateway, user-service, order-service, inventory-service]
  podTargetLabels: [app]
  podMetricsEndpoints:
    - port: http
      path: /metrics
```

Vérifie les quatre cibles après synchronisation et autorise le trafic depuis le collecteur selon ses labels réels. Dans Azure Monitor Workspace, exécute les requêtes du [guide SLO](05_DASHBOARDS_SLO_ALERTING_SLACK.md). Si tu actives Azure Managed Grafana, relie-le au workspace et attribue la lecture à son identité managée. [CRD Managed Prometheus](https://learn.microsoft.com/en-us/azure/azure-monitor/containers/prometheus-metrics-scrape-crd)

## 3. Lire les logs et corréler une trace

Configure la collecte stdout/stderr pour `app` dans Container Insights. Exécute une commande de test, puis interroge le workspace Log Analytics.

```kusto
ContainerLogV2
| where TimeGenerated > ago(30m) and PodNamespace == "app"
| where tostring(LogMessage) contains "/api/orders"
| project TimeGenerated, PodName, ContainerName, LogMessage
| order by TimeGenerated desc
```

Dans les backends, ajoute la distribution Azure Monitor OpenTelemetry pour Node.js et `@azure/identity` dans les dépendances verrouillées. Initialise un seul SDK par processus avant les imports Express. Utilise un mode Azure conditionné par la configuration et garde un mode OTLP pour le lab local. Dans Azure, configure le SDK avec `APPLICATIONINSIGHTS_CONNECTION_STRING` et `WorkloadIdentityCredential`. Pour chaque backend, lie l’identité managée à son ServiceAccount et ajoute le label Pod `azure.workload.identity/use: "true"`. Donne à l’identité le rôle `Monitoring Metrics Publisher` au périmètre de la ressource Application Insights. Une fois l’ingestion Entra validée, désactive l’authentification locale d’Application Insights.

Configure un `service.name` différent pour chaque backend, la propagation W3C sur le `fetch` Node via l’instrumentation Undici ou l’injection explicite, et un taux d’échantillonnage adapté au test. Évite de collecter les corps de commande, les en-têtes d’authentification et les données personnelles. Ajoute le trace ID aux logs applicatifs si tu veux joindre les traces à `ContainerLogV2`. [Azure Monitor OpenTelemetry pour Node.js](https://learn.microsoft.com/en-us/azure/azure-monitor/app/opentelemetry-nodejs-exporter) · [Authentification Entra pour Application Insights](https://learn.microsoft.com/en-us/azure/azure-monitor/app/azure-ad-authentication) · [Workload Identity AKS](https://learn.microsoft.com/en-us/azure/aks/workload-identity-overview)

Après une commande HTTP 201, récupère l’identifiant d’opération dans l’écran de transaction Application Insights, puis vérifie les trois backends sur le même identifiant dans le workspace lié.

```kusto
union withsource=Signal AppRequests, AppDependencies
| where TimeGenerated > ago(30m) and OperationId == "<operation-id>"
| project TimeGenerated, Signal, AppRoleName, Name, ResultCode, DurationMs, Id, ParentId
| order by TimeGenerated asc
```

## 4. Vérifier l’alerte

Crée une règle Prometheus pour une cible stock dégradée ou disparue. Après avoir confirmé que le monitor répercute bien le label `app`, une expression de départ est `(up{app="inventory-service"} == 0) or absent(up{app="inventory-service"})`. Restreins la règle au cluster `dev` et fixe une durée supérieure à l’intervalle de scrape. Branche un Action Group e-mail et teste son envoi. Complète par une alerte sur le taux de 5xx des commandes avec un seuil de trafic minimum.

Dans le lab, fusionne une PR de test qui passe le stock à zéro réplique. Vérifie les séries, l’état de l’alerte et la réception de la notification. Fusionne le revert, attends le retour au vert et rejoue la recette. Le stock en mémoire est réinitialisé par le redémarrage. Consigne les horodatages de la panne, de l’alerte et du rétablissement. [Azure Monitor et Action Groups](https://learn.microsoft.com/en-us/azure/azure-monitor/alerts/action-groups)

Suite · [12 — Recette, coûts et cycle de vie](12_RECETTE_CYCLE_DE_VIE_AZURE.md)
