# Microservices Application

Une application microservices avec deux environnements de déploiement. Le frontend Nginx appelle une API Gateway et trois services Node.js pour les utilisateurs, les commandes et le stock.

## Choisir un environnement

| | Local | Azure |
| --- | --- | --- |
| Démarrage | Docker Compose pour la recette rapide, Minikube pour le parcours Kubernetes | Terraform provisionne une VM K3s et Azure Container Registry |
| CI | Jenkins sur le poste, `TARGET_REGISTRY=dockerhub` | Même Jenkinsfile sur le poste, `TARGET_REGISTRY=acr` |
| CD | Argo CD dans Minikube suit les manifests `k8s/` | Argo CD sur K3s suit le dépôt GitOps Azure et déploie les images ACR par digest |
| Documentation | [Démarrer en local](docs/README.md#parcours-local) | [Préparer et déployer sur Azure](docs/README.md#parcours-azure) |

## Structure du dépôt

| Chemin | Rôle |
| --- | --- |
| [services/](services/) | Code et Dockerfiles communs aux deux environnements |
| [Jenkinsfile](Jenkinsfile) | Pipeline partagé pour construire, scanner, publier et préparer les promotions GitOps |
| [docker-compose.yml](docker-compose.yml), [k8s/](k8s/) | Compose, manifests Minikube et observabilité locale. Les manifests applicatifs servent aussi de base au rendu Azure |
| [infra/k3s-dev/](infra/k3s-dev/), [gitops/k3s/](gitops/k3s/) | Infrastructure et amorçage Argo CD pour le déploiement Azure |
| [docs/](docs/README.md) | Étapes de déploiement, résultats de recette et feuille de route |

## Démarrage rapide en local

```bash
docker compose up -d --build
```

Ouvre [le frontend](http://localhost:4000) pour passer une commande, ou lance `bash scripts/check-order-flow.sh http://localhost:4000` pour rejouer le test métier.

## État du projet

Le parcours local a été testé avec Compose, Jenkins et Minikube. Les preuves couvrent le flux de commande, la synchronisation Argo CD, le rollback et l’observabilité.

Le chantier actuel est **Azure**. Le Terraform K3s, le test des cinq images, le rendu GitOps et la promotion vers un dépôt de test ont été vérifiés localement. Le prochain jalon est de confirmer une taille de VM autorisée puis de relire le premier plan Terraform sur l’abonnement. [Feuille de route](docs/ROADMAP_SRE_DEVOPS_PROJECT.md)
