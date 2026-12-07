# 02 — Kubernetes local et namespaces

## Préparer le cluster et les images

Ce guide utilise Minikube, Docker et `kubectl`. Depuis la racine du dépôt, démarre le cluster et vérifie que son nœud est `Ready`. Les manifests emploient des références `devsecops/…` avec des tags définis dans Git. Construis les images avec Docker, importe-les dans le nœud, puis attribue-leur les références exactes attendues par les Deployments. [Installation de Minikube](https://minikube.sigs.k8s.io/docs/start/) · [Gestion des images dans Minikube](https://minikube.sigs.k8s.io/docs/commands/image/)

```bash
minikube start -p minikube --driver=docker --container-runtime=docker
kubectl --context=minikube get nodes
for service in api-gateway order-service inventory-service user-service frontend; do
  image=$(awk '$1 == "image:" {print $2; exit}' "k8s/$service-deployment.yaml")
  host_image="cartops-local/$service:dev"
  test -n "$image" || exit 1
  docker build --tag "$host_image" "./services/$service" || exit 1
  minikube -p minikube image load --daemon "$host_image" || exit 1
  minikube -p minikube image tag "$host_image" "$image" || exit 1
  minikube -p minikube image ls | grep -Fqx "docker.io/$image" || exit 1
done
kubectl --context=minikube apply -f k8s/00-namespaces.yaml
kubectl --context=minikube apply --dry-run=server -f k8s/
kubectl --context=minikube apply -f k8s/
for service in api-gateway order-service inventory-service user-service frontend; do
  kubectl --context=minikube -n app rollout status "deployment/$service" --timeout=180s || exit 1
done
kubectl --context=minikube -n app get deploy,pod,svc
```

Si `kubectl` n’est pas installé sur le poste, remplace `kubectl --context=minikube` par `minikube -p minikube kubectl --` dans les exemples.

Le dry-run demande au serveur Kubernetes de valider les objets avant l’application réelle. La commande `kubectl apply -f k8s/` traite les fichiers à la racine du répertoire. L’application située dans `k8s/argocd/` sera installée à l’étape GitOps. En cas de reconstruction avec un tag déjà utilisé, redémarre les déploiements de ton lab pour que les Pods emploient l’image reconstruite. Pour une livraison révisable, utilise ensuite un digest.

| Namespace | Ressources prévues |
| --- | --- |
| `app` | Les cinq Deployments et leurs Services |
| `argocd` | Réservé à Argo CD, installé à l’étape 03 |
| `monitoring` | Réservé à Prometheus et Grafana, installés à l’étape 04 |
| `logging` | Réservé à Loki et à la collecte, installés à l’étape 04 |
| `tracing` | Réservé à Jaeger et, selon le montage, à un collecteur OTLP |

Ces namespaces organisent les ressources par rôle. Les règles réseau entre workloads font partie du [durcissement AKS](10_ARGOCD_AKS.md).

## Vérifier les dépendances

Le frontend dépend du Service `api-gateway` sur 8000. La Gateway contacte `user-service-svc`, `order-service-svc` et `inventory-service-svc`. Le backend des commandes contacte aussi `inventory-service-svc`. Les quatre backends ont chacun deux noms de Service dans les manifests. Chaque paire sélectionne les mêmes Pods. Les EndpointSlices permettent de vérifier que les Services dirigent le trafic vers des Pods prêts. Pour une adaptation Azure, conserve les noms utilisés par Nginx et les variables d’environnement, ou adapte l’ensemble dans le même changement Git.

```bash
kubectl --context=minikube -n app get endpointslices
kubectl --context=minikube -n app port-forward svc/frontend-svc 8080:80
```

Dans un autre terminal, exporte `BASE_URL=http://127.0.0.1:8080` et exécute [la recette métier](01_ARCHITECTURE_ET_DOCKER_COMPOSE.md#rejouer-la-recette-métier). Elle contrôle les trois services métier dans `/gateway-health`, une réponse HTTP 201 et la baisse du stock. Les probes `/healthz` des backends vérifient le processus individuel. Pour une image en erreur, regarde les événements avec `kubectl --context=minikube -n app describe pod <pod>`. Lorsque le frontend redémarre, vérifie l’existence du Service `api-gateway`, puis les logs Nginx.

Le passage à des Services `ClusterIP`, à des règles réseau explicites et aux digests ACR est détaillé dans [le guide AKS](10_ARGOCD_AKS.md).

## Résultat de la recette

Sur un profil Minikube isolé avec Kubernetes 1.37.0, l’API a accepté les manifests en dry-run. Les cinq namespaces étaient actifs, les cinq Deployments étaient disponibles et les Services du parcours avaient des endpoints prêts. La commande envoyée via le frontend en port-forward a renvoyé HTTP 201. Le stock de `item3` est passé de 200 à 198. Les endpoints `/healthz` et `/metrics` répondaient aussi via Nginx.

Le premier essai avec `minikube image build` avait laissé deux images absentes du nœud. Les Pods frontend et commandes étaient en `ImagePullBackOff`. La construction Docker suivie de l’import et de la vérification des tags a résolu ces deux erreurs.
