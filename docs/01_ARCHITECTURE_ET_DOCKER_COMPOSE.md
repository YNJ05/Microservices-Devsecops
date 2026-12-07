# 01 — Architecture et Docker Compose

## Comprendre les cinq composants

| Composant | Port conteneur | Responsabilité |
| --- | --- | --- |
| `frontend` | 8080 | Interface statique Nginx et reverse proxy vers `api-gateway:8000` |
| `api-gateway` | 8000 | Routage des requêtes `/api/users`, `/api/orders` et `/api/inventory` |
| `user-service` | 3003 | Liste et gestion des utilisateurs de démonstration |
| `order-service` | 3001 | Réservation du stock avant création d’une commande |
| `inventory-service` | 3002 | Consultation, réservation et réapprovisionnement du stock |

Le navigateur utilise le frontend. Le backend des commandes appelle directement le stock. Les quatre backends exposent `/healthz`, `/health` et `/metrics`. Le dossier [services/](../services) regroupe les cinq composants et leurs Dockerfiles. Compose publie actuellement les ports hôte 4000 et 8000. Utilise le lab dans un environnement local de confiance et limite les ports à l’interface loopback si ta machine est sur un réseau partagé.

## Démarrer depuis la racine

```bash
docker compose config --services
docker compose up -d --build --wait --wait-timeout 120
docker compose ps
docker compose logs --tail=40 frontend api-gateway order-service inventory-service user-service
```

Vérifie que les cinq services apparaissent. Ouvre l’interface à [localhost:4000](http://localhost:4000). Le frontend livré est le contenu de `services/frontend/public/` servi par Nginx. `services/frontend/src/index.js` ne démarre pas dans son image Docker.

## Rejouer la recette métier

Exécute ce bloc Bash avec `curl` et `jq` dans un lab dédié. Il réserve deux unités de `item3`. La même recette sert sous Kubernetes et AKS en fixant `BASE_URL` sur le port-forward du frontend.

```bash
set -euo pipefail
lab_url="${BASE_URL:-http://127.0.0.1:4000}"

curl -fsS "$lab_url/" >/dev/null
curl -fsS "$lab_url/gateway-health" | jq -e '
  .services | [.users.status, .orders.status, .inventory.status] | all(. == "UP")
'
before=$(curl -fsS "$lab_url/api/inventory" | jq -er '.item3')
test "$before" -ge 2
response_file=$(mktemp)
trap 'rm -f "$response_file"' EXIT
status=$(curl -sS -o "$response_file" -w '%{http_code}' \
  -H 'Content-Type: application/json' \
  -d '{"item":"item3","quantity":2}' "$lab_url/api/orders")
test "$status" = 201
jq -er 'select(.success == true) | .orderId' "$response_file"
after=$(curl -fsS "$lab_url/api/inventory" | jq -er '.item3')
test "$after" -eq "$((before - 2))"
printf 'HTTP %s, stock item3 %s -> %s\n' "$status" "$before" "$after"
```

## Vérifier les sondes et arrêter le lab

Les cinq conteneurs doivent être `healthy` dans `docker compose ps`. Le healthcheck du frontend interroge `127.0.0.1:8080`. Nginx écoute en IPv4 sur ce port non privilégié depuis l’étape 06. Sur l’ancienne image, `localhost` pouvait être résolu vers `::1`, ce qui faisait échouer la sonde. Reconstruis l’image avec `--build` pour appliquer le changement.

Les backends répondent `OK` sur `/healthz`. Pour vérifier aussi les métriques exposées via Nginx après la recette de commande, cherche le compteur HTTP de la Gateway.

```bash
curl -fsS http://127.0.0.1:4000/healthz
curl -fsS http://127.0.0.1:4000/metrics | grep '^http_requests_total'
docker compose down
```

Les données de démo sont en mémoire. Note le commit, le résultat et le stock observé avant l’arrêt.

## Résultat de la recette

Le 6 décembre 2026, la recette a été rejouée dans un projet Compose isolé sur la nouvelle arborescence. Les cinq conteneurs étaient `healthy`. Les quatre backends répondaient sur `/healthz` et `/metrics`. La commande envoyée via Nginx a renvoyé HTTP 201 et le stock de `item3` est passé de 200 à 198.
