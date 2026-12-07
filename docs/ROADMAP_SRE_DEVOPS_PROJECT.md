# Feuille de route de Microservices Application

## État du dépôt

| Domaine | Disponible | À vérifier ou à réaliser |
| --- | --- | --- |
| Application | Quatre backends Node.js, un frontend Nginx et cinq Dockerfiles dans [services/](../services), avec Compose à la racine. Étape 01 validée après correction du healthcheck Nginx | Réutiliser la recette comme contrôle sous Kubernetes et AKS |
| Kubernetes | Deployments, Services et probes dans `k8s/`. Étape 02 validée sur Minikube avec cinq Pods prêts et une commande HTTP 201 | Réutiliser la recette comme contrôle après la première synchronisation Argo CD |
| CI | Audit npm, builds et scan Trivy du frontend vérifiés sur Jenkins. Script de promotion par digest rétabli et testé sur un dépôt local | Valider la publication Docker Hub et la préparation d’une PR avec les accès du projet |
| GitOps | Promotion, self-heal et rollback vérifiés sur Argo CD Core dans Minikube | Reproduire le parcours sur la plateforme Azure avec ACR et le dépôt GitOps |
| Observabilité | Étapes 04 et 05 validées sur Minikube. Quatre cibles Prometheus, logs Loki, trace Jaeger corrélée et alerte de stock testée jusqu’au rétablissement | Configurer la notification externe et reproduire la surveillance sur Azure |
| Durcissement | Étape 06 validée avec Pod Security, scans des cinq images et test des NetworkPolicies sur Calico | Transposer les règles au CNI et aux endpoints du parcours AKS |
| Azure | Guides et critères de recette | Écrire, relire et appliquer Terraform, puis valider la chaîne Azure |

La [recette Compose du 6 décembre 2026](01_ARCHITECTURE_ET_DOCKER_COMPOSE.md#résultat-de-la-recette) a confirmé les cinq conteneurs `healthy`, une réponse HTTP `201` et deux unités de stock réservées via Nginx. Les commandes, le stock et les utilisateurs sont en mémoire et peuvent être réinitialisés lors d’un redémarrage.

## Ordre de réalisation

**Étape 00 — Organiser le dépôt.** Les cinq composants sont regroupés dans `services/`. Les points d’entrée Compose, Kubernetes et Jenkins sont indiqués dans le [README](../README.md). Les commandes suivantes partent de la racine.

1. **Fixer la référence applicative.** Rejouer [Compose](01_ARCHITECTURE_ET_DOCKER_COMPOSE.md), corriger les écarts d’exécution, puis reproduire le même test sur [Kubernetes local](02_KUBERNETES_ET_NAMESPACES.md) si tu veux un environnement de test local.
2. **Cadrer et déployer Azure.** Valider [la topologie et les coûts](07_ARCHITECTURE_AZURE.md), puis créer le [bootstrap Terraform et la plateforme](08_TERRAFORM_AKS_ACR.md). Vérifier d’abord l’accès par Bastion, le DNS privé et les identités.
3. **Brancher la CI et la CD.** Construire et publier les cinq images via [Jenkins sur Azure](09_JENKINS_ACR.md), déployer une première révision puis [promouvoir un changement via Argo CD](10_ARGOCD_AKS.md). L’équivalent local est dans le [guide Jenkins et Argo CD](03_GITOPS_CICD_ARGO_CD.md).
4. **Observer et opérer.** Connecter [Azure Monitor](11_OBSERVABILITE_AZURE.md), rejouer un incident de lab, mesurer le rollback et suivre les coûts avec [la recette finale](12_RECETTE_CYCLE_DE_VIE_AZURE.md). Les guides locaux couvrent [collecte](04_OBSERVABILITE_PLG_JAEGER.md), [SLO](05_DASHBOARDS_SLO_ALERTING_SLACK.md) et [contrôles DevSecOps](06_BONUS_CARRIERE_ET_DEVSECOPS.md).

## Résultat du MVP

Une modification fusionnée dans le dépôt applicatif déclenche Jenkins sur Azure. La CI valide le code, scanne les images, les publie dans ACR par tag et capture leurs digests. Une PR de promotion modifie l’état désiré. Après revue et fusion, Argo CD réconcilie AKS et le flux métier est testé sur le réseau privé. Azure Monitor permet ensuite d’identifier le déploiement, retrouver les signaux et vérifier une alerte.

Le MVP couvre un environnement `dev`. Les extensions planifiées sont un environnement de staging avec son propre state, la persistance des données, le filtrage réseau sortant, la signature des images et une démo publique protégée si nécessaire.
