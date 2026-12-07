# Documentation de Microservices Application

Microservices Application réunit un frontend Nginx, une API Gateway et trois services Node.js pour les utilisateurs, les commandes et le stock. Le parcours commence sur le poste de développement et détaille le déploiement de la même application sur Azure avec Terraform, Jenkins, ACR et Argo CD. Le [README du dépôt](../README.md) présente l’arborescence et le démarrage local.

La [feuille de route](ROADMAP_SRE_DEVOPS_PROJECT.md) distingue le code disponible, les écarts à corriger et les critères de validation de chaque étape.

## Parcours local

| Étape | Guide | Résultat attendu |
| --- | --- | --- |
| 01 | [Architecture et Docker Compose](01_ARCHITECTURE_ET_DOCKER_COMPOSE.md) | Une commande HTTP 201 réduit le stock via Nginx |
| 02 | [Kubernetes et namespaces](02_KUBERNETES_ET_NAMESPACES.md) | Les cinq déploiements sont prêts sur Minikube |
| 03 | [Jenkins et Argo CD](03_GITOPS_CICD_ARGO_CD.md) | Une image scannée est promue par digest via Git |
| 04 | [Métriques, logs et traces](04_OBSERVABILITE_PLG_JAEGER.md) | Les trois signaux sont consultables pour une commande |
| 05 | [Dashboards, SLO et alertes](05_DASHBOARDS_SLO_ALERTING_SLACK.md) | Un incident de lab déclenche une alerte puis se résout |
| 06 | [Contrôles DevSecOps et preuves](06_BONUS_CARRIERE_ET_DEVSECOPS.md) | Les échecs de sécurité et le rollback sont démontrables |

## Parcours Azure

| Étape | Guide | Résultat attendu |
| --- | --- | --- |
| 07 | [Architecture Azure sécurisée](07_ARCHITECTURE_AZURE.md) | Région, topologie, budget et accès choisis |
| 08 | [Terraform, réseau, AKS et ACR](08_TERRAFORM_AKS_ACR.md) | Le state, l’API AKS, le registre et le coffre utilisent le réseau privé |
| 09 | [Jenkins et publication ACR](09_JENKINS_ACR.md) | Les cinq images scannées sont publiées avec leurs digests |
| 10 | [GitOps Argo CD sur AKS](10_ARGOCD_AKS.md) | Le merge d’une PR déclenche le déploiement dans AKS |
| 11 | [Observabilité Azure](11_OBSERVABILITE_AZURE.md) | Les métriques, les logs, les traces et une alerte sont vérifiés |
| 12 | [Recette, coûts et cycle de vie](12_RECETTE_CYCLE_DE_VIE_AZURE.md) | Le lab est démontrable et sa remise en service documentée |

Le guide 01 sert de test de référence pour Azure. Les étapes 02 à 06 servent à pratiquer chaque composant en local et leurs résultats peuvent être reproduits directement dans les étapes Azure correspondantes.

Référence académique du parcours local · *Cycle de vie DevOps complet — Intégration, Déploiement GitOps et Observabilité totale d’une application microservices*, Zakarya Belaid et Adil El Hihi, sous la direction de Hassan El Farssi, INPT.
