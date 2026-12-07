# 05 — Dashboards, SLO et alertes

## Tableau de bord du parcours de commande

Le tableau de bord **Microservices Application · Parcours de commande** est provisionné dans le dossier **Microservices Application** de Grafana. Ouvre-le après le port-forward de `svc/grafana`. [Manifeste du dashboard](../k8s/observability/grafana-dashboard.yaml)

| Panneau | Ce qu’il mesure |
| --- | --- |
| Débit | Requêtes POST de commande par seconde, tous codes HTTP confondus |
| Commandes réussies | Part des réponses HTTP 201 parmi les requêtes éligibles sur cinq minutes |
| Latence p95 | 95e percentile estimé des réponses HTTP 201 de la Gateway sur cinq minutes |
| Erreurs serveur | Part des réponses HTTP 5xx parmi les requêtes éligibles sur cinq minutes |
| Commandes confirmées | Compteur du service métier depuis son dernier démarrage |
| Stock | Quantité disponible par article |
| Disponibilité du stock | Au moins une cible `inventory-service` répond au scrape Prometheus |

## Objectifs du lab

- **Fiabilité.** Au moins **99 % de réponses HTTP 201** sur les POST de commande éligibles. Les réponses 4xx sont exclues du dénominateur.
- **Latence.** Une **p95 inférieure à 500 ms** sur les commandes HTTP 201.

Les panneaux utilisent une fenêtre de cinq minutes pour le lab. Les ratios restent sans valeur lorsque le débit éligible est nul. Lis le volume et la durée du test à côté des mesures. Un petit échantillon de recette ne démontre pas l’atteinte d’un SLO sur une longue période.

## Installer et vérifier les règles

Prometheus évalue les règles toutes les dix secondes. Les alertes actives sont envoyées à l’Alertmanager interne, qui est disponible dans Grafana et sur son propre port-forward. [Règles Prometheus](../k8s/observability/prometheus.yaml) · [Alertmanager](../k8s/observability/alertmanager.yaml)

| Règle | Déclenchement |
| --- | --- |
| `CartOpsInventoryUnavailable` | Aucune cible du stock à `UP` pendant 30 secondes. Couvre une cible en échec ou disparue |
| `CartOpsOrderServerErrors` | Plus de 1 % de 5xx pendant deux minutes, avec au moins 20 demandes éligibles estimées sur cinq minutes |

Depuis la racine, remplace le contexte par celui de ton lab si nécessaire. Si Prometheus tourne déjà, attends la projection du nouveau fichier dans le Pod avant le rechargement.

```bash
kubectl --context=minikube apply --dry-run=server -f k8s/observability/
kubectl --context=minikube apply -f k8s/observability/
kubectl --context=minikube -n monitoring rollout status deploy/grafana
kubectl --context=minikube -n monitoring rollout status deploy/alertmanager
kubectl --context=minikube -n monitoring exec deploy/prometheus -- \
  promtool check config /etc/prometheus/prometheus.yml
kubectl --context=minikube -n monitoring exec deploy/prometheus -- sh -c 'kill -HUP 1'
```

Dans des terminaux séparés, ouvre les interfaces nécessaires.

```bash
kubectl --context=minikube -n monitoring port-forward svc/grafana 3000:3000
kubectl --context=minikube -n monitoring port-forward svc/prometheus 9090:9090
kubectl --context=minikube -n monitoring port-forward svc/alertmanager 9093:9093
kubectl --context=minikube -n app port-forward svc/frontend-svc 8080:80
```

Le récepteur `cartops-lab` permet de consulter les alertes actives dans Alertmanager. La livraison Slack ou e-mail demande une configuration de notification externe. Garde les secrets du canal hors Git. [Configuration Alertmanager](https://prometheus.io/docs/alerting/latest/configuration/)

## Rejouer la panne de stock

1. Utilise le profil de lab avec l’auto-sync Argo CD de test en pause. Note le nombre de répliques de `inventory-service` et réussis une commande de référence.
2. Ramène `inventory-service` à zéro réplique. Vérifie le champ `.services.inventory.status` de `/gateway-health` et le code HTTP de la commande. `/gateway-health` peut renvoyer HTTP 200 alors que le stock est indisponible.
3. Attends `Firing` dans Prometheus puis l’alerte active dans Alertmanager.
4. Restaure le nombre de répliques initial, attends `Ready`, puis vérifie que l’alerte est résolue et rejoue [la recette de commande](01_ARCHITECTURE_ET_DOCKER_COMPOSE.md#rejouer-la-recette-métier). Le stock en mémoire repart de sa valeur initiale au redémarrage.

Avec les port-forwards ci-dessus, les commandes suivantes exposent les états du test. Exécute les commandes de rétablissement après avoir observé l’alerte.

```bash
replicas=$(kubectl --context=minikube -n app get deploy inventory-service -o jsonpath='{.spec.replicas}')
kubectl --context=minikube -n app scale deploy/inventory-service --replicas=0
curl -fsS http://127.0.0.1:8080/gateway-health | jq '.services.inventory'
curl -fsS http://127.0.0.1:9090/api/v1/alerts | jq '.data.alerts'
curl -fsS http://127.0.0.1:9093/api/v2/alerts | jq 'map({labels, status})'

kubectl --context=minikube -n app scale deploy/inventory-service --replicas="$replicas"
kubectl --context=minikube -n app rollout status deploy/inventory-service
```

## Résultat dans Minikube

Grafana a chargé les sept panneaux et les requêtes du SLI. Sur le petit échantillon avant la panne, le ratio observé était de 100 % et la p95 estimée était d’environ 24 ms.

Des séries synthétiques passées à `promtool` ont confirmé l’exclusion des 4xx, l’absence de ratio sans trafic éligible et le seuil de volume de l’alerte 5xx.

| Contrôle | Résultat |
| --- | --- |
| Stock arrêté | La Gateway indiquait `DOWN` et la commande renvoyait HTTP 503 |
| Déclenchement | `CartOpsInventoryUnavailable` était `Firing` dans Prometheus et active dans Alertmanager 53 secondes après la mise à zéro des répliques |
| Rétablissement | Après restauration de la réplique, le stock était `UP` et l’alerte résolue dans les deux outils au bout de 20 secondes |
| Recette finale | HTTP 201 et stock de `item3` passé de 200 à 198 |

Sur Azure, le parcours d’observabilité gérée est décrit dans [l’étape 11](11_OBSERVABILITE_AZURE.md).
