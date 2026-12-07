# 09 — Jenkins sur Azure et publication dans ACR

L’étape 08 fournit le contrôleur et l’agent privés. Le [pipeline local](../Jenkinsfile) sert de référence pour le build et le scan. Ajoute un fichier `Jenkinsfile.azure` et une configuration Jenkins versionnée et sans secrets pour le job Azure.

## 1. Installer le contrôleur et l’agent

1. Sur la VM contrôleur, installe Jenkins LTS et une version Java compatible. Prévois un disque persistant pour `JENKINS_HOME` et une sauvegarde chiffrée avec contrôle d’accès. Installe les plugins nécessaires au pipeline et à l’agent SSH avec des versions suivies.
2. Configure le contrôleur avec zéro exécuteur local, un compte d’administration, un rôle de consultation et l’accès via tunnel SSH. Lie l’interface Jenkins à la boucle locale du contrôleur si l’accès passe par ce tunnel. Si le contrôleur lance l’agent via le plugin SSH Build Agents, autorise uniquement ce trafic du contrôleur vers l’agent en TCP 22 et vérifie l’empreinte hôte.
3. Sur la VM agent, installe Java, Git, Bash, Docker avec Buildx, Node.js LTS, Trivy, Azure CLI et les outils de validation du lab. Utilise un compte dédié, un seul exécuteur et un builder isolé, idéalement Docker rootless. Étiquette l’agent `azure-release`. Cette VM porte une identité capable de publier dans ACR et exécute uniquement le code de `main` déjà revu.
4. Configure le job Azure pour lire le dépôt source et le fichier `Jenkinsfile.azure` sur `main` uniquement. Démarre par un build manuel, puis active le polling SCM. Un éventuel job de validation de PR non revue doit utiliser un agent isolé, sans accès aux credentials ni à l’identité de publication.
5. Conserve la clé de la GitHub App de promotion dans Key Vault. L’installation de l’app cible uniquement le dépôt GitOps avec les droits Contents et Pull requests nécessaires. Configure sa rotation et la génération de jetons courts pour l’étape de promotion. Garde les identités de lecture du dépôt source et d’Argo CD séparées.

[Isolation du contrôleur Jenkins](https://www.jenkins.io/doc/book/security/controller-isolation/) · [Gestion des agents Jenkins](https://www.jenkins.io/doc/book/managing/nodes/)

## 2. Vérifier ACR depuis l’agent

Prends `ACR_NAME` et `ACR_LOGIN_SERVER` dans les outputs Terraform. Si l’identité agent est attribuée par l’utilisateur, configure aussi son client ID dans `JENKINS_AGENT_CLIENT_ID`.

```bash
getent ahostsv4 "$ACR_LOGIN_SERVER"
az login --identity --client-id "$JENKINS_AGENT_CLIENT_ID" --output none
az acr login --name "$ACR_NAME"
```

Pour une identité système, utilise `az login --identity --output none`. Le pipeline utilise des répertoires temporaires distincts pour `AZURE_CONFIG_DIR` et `DOCKER_CONFIG` pendant la publication, sans jeton dans Git ni dans les logs. Avec ACR en mode classique, `AcrPush` attribue les droits de données. Si la CLI doit résoudre les métadonnées ARM du registre, attribue `Reader` sur ce seul ACR. Après le test, ferme la session Docker et nettoie les credentials de test. [Identité managée et connexion ACR](https://learn.microsoft.com/en-us/azure/container-registry/container-registry-authentication-managed-identity)

## 3. Implémenter le pipeline Azure

| Stage | Travail à réaliser |
| --- | --- |
| Checkout | Lire le commit exact de la branche protégée. Associer au build le SHA complet et créer un tag unique dérivé du SHA et du numéro de build |
| Validation | Utiliser les lockfiles des quatre backends, auditer les dépendances de production avec `npm audit` et valider les Dockerfiles et manifests concernés |
| Build et recette | Construire les images `frontend`, `api-gateway`, `user-service`, `order-service` et `inventory-service`. Charger les images du build dans Compose avec un override CI et exécuter [la recette](01_ARCHITECTURE_ET_DOCKER_COMPOSE.md#rejouer-la-recette-métier). Utiliser un projet Compose isolé, gérer les noms de conteneur et ports fixés par le Compose local, puis nettoyer le projet |
| Scan | Lancer Trivy sur les cinq images locales, avec échec sur HIGH/CRITICAL selon la politique du lab. Archiver les rapports. Traiter une base de vulnérabilités indisponible ou un scan incomplet comme un échec |
| Publication | Publier vers les cinq dépôts d’images dans ACR uniquement après les contrôles. Vérifier les digests du manifeste publié, puis produire un artefact avec le commit source, le build, les résultats des scans et les références `<login-server>/<service>@sha256:…` |
| Promotion GitOps | Depuis la version courante du dépôt GitOps, mettre à jour les cinq digests comme un lot, valider le rendu Kustomize, pousser une branche de promotion et ouvrir une PR. Conserver le lien vers le build. Autoriser un seul envoi de promotion par SHA et gérer les tentatives partielles sans fusion automatique |

Le premier passage peut s’arrêter à la publication jusqu’à la création du dépôt GitOps à l’étape 10. Si une partie du push échoue, Jenkins ne propose aucune PR. Si le build en cours a été dépassé par une fusion plus récente, reporter ou réévaluer la promotion avant publication de la PR. Les tags de livraison et digests précédents sont conservés pour le rollback.

Sur l’agent, vérifie le contrat de build et de scan sur un seul service avant de l’intégrer à la boucle des cinq images. Ce bloc utilise l’image locale et doit précéder toute publication. Le pipeline réemploie le même objet image pour le push.

```bash
set -euo pipefail
source_sha=$(git rev-parse HEAD)
release_tag="git-${source_sha:0:12}-${BUILD_NUMBER:?Numéro de build Jenkins requis}"
image="$ACR_LOGIN_SERVER/api-gateway:$release_tag"
npm --prefix ./services/api-gateway audit --omit=dev --audit-level=high
docker build -t "$image" ./services/api-gateway
trivy image --image-src docker --scanners vuln --severity HIGH,CRITICAL --exit-code 1 "$image"
```

## 4. Valider la CI

- Un build `main` produit cinq digests ACR et les rapports. Les références sont du format attendu et correspondent aux images scannées.
- Un contrôle rouge arrête le job avant la publication. Vérifie aussi un échec temporaire de push sans PR de promotion.
- La PR cible uniquement le dépôt et le chemin `dev` prévus. Le bot ne dispose pas d’exception à la protection de `main`. Le job de publication n’a aucun credential AKS.
- Lors du premier passage, relève le SHA source, le numéro du build et les cinq références. Utilise ces références pour le bootstrap suivant.

Suite · [10 — Argo CD sur AKS](10_ARGOCD_AKS.md)
