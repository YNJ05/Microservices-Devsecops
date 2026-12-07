# Microservices Application

Application microservices avec une chaîne Cloud DevSecOps, GitOps et observabilité. Le parcours local utilise Docker Compose et Kubernetes. Le parcours Azure prévoit Terraform pour l’infrastructure, Jenkins pour la CI, Azure Container Registry pour les images et Argo CD pour le déploiement sur AKS privé.

## Architecture applicative

Le frontend Nginx transmet les requêtes à l’API Gateway. La Gateway les dirige vers les services utilisateurs, commandes et stock. Le service des commandes réserve le stock avant de confirmer une commande. Les quatre backends utilisent Node.js et Express.

## Structure du dépôt

| Chemin | Rôle |
| --- | --- |
| [services/](services) | Frontend, API Gateway et trois services métier, chacun avec son Dockerfile |
| [docker-compose.yml](docker-compose.yml) | Démarrage local des cinq composants |
| [k8s/](k8s) | Manifests Kubernetes et définition de l’application Argo CD locale |
| [Jenkinsfile](Jenkinsfile) | Audit npm, build et scan Trivy, publication Docker Hub |
| [docs/](docs/README.md) | Guides locaux, architecture Azure et critères de recette |

## Démarrage local

Depuis la racine du dépôt avec Docker et Docker Compose.

```bash
docker compose up -d --build
```

Ouvre [l’interface de démo](http://localhost:4000) pour passer une commande et consulter le stock. Pour arrêter le lab, utilise `docker compose down`.

## Où commencer

Le parcours de commande a été validé sous Docker Compose et Minikube. Jenkins a construit et scanné le frontend, et Argo CD a déployé puis restauré un digest durant la recette locale. Le tableau de bord Grafana et l’alerte de stock ont été testés jusqu’au rétablissement. Le lab applique Pod Security au namespace applicatif. Les scans des cinq images et les NetworkPolicies ont passé la [recette DevSecOps](docs/06_BONUS_CARRIERE_ET_DEVSECOPS.md#résultats-dans-le-lab). La publication avec les accès Docker Hub et GitHub du projet et le déploiement Azure restent à valider.

1. Rejouer la [recette locale](docs/01_ARCHITECTURE_ET_DOCKER_COMPOSE.md#rejouer-la-recette-métier).
2. Lire l’[architecture Azure](docs/07_ARCHITECTURE_AZURE.md), puis suivre le [guide Terraform](docs/08_TERRAFORM_AKS_ACR.md).
3. Suivre la [feuille de route](docs/ROADMAP_SRE_DEVOPS_PROJECT.md) pour la CI, la CD et la validation finale.
