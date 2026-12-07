# 04 — Métriques, logs et traces en local

| Signal | Parcours sur Minikube |
| --- | --- |
| Métriques | Prometheus découvre les quatre backends dans `app` et interroge `/metrics`. Grafana affiche les requêtes, la latence, le compteur de commandes et le stock |
| Logs | Alloy lit stdout via l’API Kubernetes avec un droit limité à `app`, puis envoie les logs à Loki |
| Traces | OpenTelemetry instrumente HTTP, Express et le `fetch` natif basé sur Undici, puis exporte les traces vers Jaeger en OTLP HTTP |
| Corrélation | Le même `trace_id` figure dans les logs de la Gateway, des commandes et du stock. Grafana peut l’utiliser pour ouvrir directement la trace Jaeger |

Les [manifests d’observabilité](../k8s/observability) installent les collecteurs et Grafana avec des versions épinglées. Alertmanager est utilisé à l’étape 05. Ils utilisent un stockage de lab éphémère et des Services internes. Prometheus et Alloy ont chacun un ServiceAccount et des droits limités au namespace `app`. [Découverte Kubernetes avec Prometheus](https://prometheus.io/docs/prometheus/latest/configuration/configuration/) · [Collecte des logs avec Alloy](https://grafana.com/docs/alloy/latest/collect/logs-in-kubernetes/) · [Jaeger](https://www.jaegertracing.io/docs/2.23/getting-started/)

## Installer la collecte

Depuis la racine, remplace le contexte `minikube` si ton profil porte un autre nom. La commande de création du secret sert à la première installation. Garde le fichier du mot de passe dans un dossier privé pour te connecter à Grafana avec le compte `admin`.

```bash
kubectl --context=minikube apply -f k8s/00-namespaces.yaml
password_file=$(mktemp)
openssl rand -hex 24 | tr -d '\n' > "$password_file"
kubectl --context=minikube -n monitoring create secret generic grafana-admin \
  --from-file=password="$password_file"
kubectl --context=minikube apply --dry-run=server -f k8s/observability/
kubectl --context=minikube apply -f k8s/observability/
kubectl --context=minikube -n monitoring get pods
kubectl --context=minikube -n logging get pods
kubectl --context=minikube -n tracing get pods
```

## Déployer les backends instrumentés

Reconstruis et charge les images avec la méthode de [l’étape 02](02_KUBERNETES_ET_NAMESPACES.md), puis applique les manifests applicatifs. Si tu réutilises les tags du lab, vérifie que les Pods ont été recréés avec les nouvelles images. Si Argo CD suit ton dépôt applicatif, livre les nouveaux manifests et digests via Git. Dans le profil isolé de recette, l’auto-sync de l’application temporaire de l’étape 03 a été suspendu pendant le déploiement direct.

Les backends utilisent Node.js 24 et démarrent la collecte des traces quand un endpoint OTLP est configuré. Kubernetes fournit `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT=http://jaeger.tracing.svc.cluster.local:4318/v1/traces`. Le service est identifié par son nom de package et propage le contexte W3C. Les probes `/healthz` et les collectes `/metrics` sont exclues des traces. [OpenTelemetry Node.js](https://opentelemetry.io/docs/languages/js/getting-started/nodejs/) · [Configuration de l’export OTLP](https://opentelemetry.io/docs/specs/otel/protocol/exporter/)

## Vérifier une commande

Lance les port-forwards dans des terminaux séparés.

```bash
kubectl --context=minikube -n app port-forward svc/frontend-svc 8080:80
kubectl --context=minikube -n monitoring port-forward svc/grafana 3000:3000
kubectl --context=minikube -n tracing port-forward svc/jaeger 16686:16686
```

1. Lance la [recette métier](01_ARCHITECTURE_ET_DOCKER_COMPOSE.md#rejouer-la-recette-métier) avec `BASE_URL=http://127.0.0.1:8080`.
2. Dans Grafana Explore, choisis Prometheus et interroge `up{job="cartops"}`. Les quatre cibles doivent être à `1`. Vérifie ensuite `orders_total{status="confirmed"}`, `inventory_stock_level_total{item_id="item3"}` et `http_request_duration_seconds_bucket{service="api-gateway",method="POST",status_code="201"}`.
3. Dans Grafana Explore, choisis Loki et interroge `{namespace="app",container="api-gateway"} |= "POST /api/orders"`. Récupère le `trace_id` de la réponse 201, puis cherche-le avec `{namespace="app"} |= "trace_id=<id>"`. Vérifie les logs de la Gateway, des commandes et du stock.
4. Ouvre le lien TraceID depuis le log ou affiche la trace dans Jaeger. Les trois services doivent apparaître dans une même trace. Le port-forward expose l’interface Jaeger sur `http://127.0.0.1:16686`.

Les ressources de collecte restent actives dans Minikube entre les recettes. Les logs et métriques sont stockés dans les volumes `emptyDir` du lab et les traces en mémoire dans Jaeger. Les données peuvent être perdues au remplacement d’un Pod. Pour le parcours cloud, [Azure Monitor](11_OBSERVABILITE_AZURE.md) reprend les trois signaux.

## Résultat de la recette

Sur Minikube, la commande via Nginx a renvoyé **HTTP 201** et le stock de `item3` est passé de **200 à 198**. Les quatre cibles applicatives étaient `UP`. Le compteur de commandes, le stock et l’histogramme de latence HTTP ont été vérifiés en interrogeant Prometheus depuis Grafana.

Loki a renvoyé les logs de la Gateway, des commandes et du stock pour le trace ID `bede441e337a36809b2556901453013c`. Jaeger a retrouvé le même identifiant avec **26 spans** sur les trois services. Docker Compose a aussi passé la recette métier avec les nouvelles images Node.js 24.
