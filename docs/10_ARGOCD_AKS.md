# 10 — GitOps Argo CD sur AKS

Le dépôt source contient le code de l’application, Compose, Kubernetes local, la CI et Terraform. Le dépôt GitOps privé contient les manifests effectivement appliqués dans Azure. Les changements Azure transitent par pull request.

## 1. Préparer le dépôt GitOps

Crée un dépôt GitOps avec `apps/microservices/base/` et `apps/microservices/overlays/dev/`. Ajoute à la base une copie initiale des manifests de l’application issus de [k8s](../k8s), avec la référence du commit source. Garde les ressources propres à l’environnement dans l’overlay. Le namespace `app`, les CRD, Argo CD et les éléments à privilèges sont amorcés par l’opérateur avant la sync applicative. Évite de donner à Jenkins l’écriture sur les définitions de projets ou le bootstrap de plateforme.

| Adaptation du rendu Azure | Résultat à vérifier |
| --- | --- |
| Images | Cinq références ACR par digest depuis Jenkins, aucun placeholder |
| Services | `ClusterIP` pour le frontend et les backends, sans `nodePort` résiduel. Garder `api-gateway:8000` pour Nginx et les noms `*-svc` référencés par les backends |
| Probes | Frontend sur son port HTTP réel et `/`. Backends sur `/healthz`. Le Service frontend garde le port 80 et cible le port 8080 du conteneur Nginx non root |
| Isolation | ServiceAccounts dédiés, token API Kubernetes désactivé pour les workloads qui n’en ont pas besoin, ressources bornées, seccomp `RuntimeDefault`, exécution non root et capacités minimales |
| État | Une réplique pour chaque service qui modifie des données en mémoire. Pour ces services, un rollout sans coexistence de deux versions, par exemple `Recreate`, rend le test cohérent au prix d’une interruption |
| Observabilité | Ports HTTP nommés, paramètres OpenTelemetry et références Key Vault déclaratives. Les add-ons Azure et la configuration de collecte suivent l’étape 11 |

Active progressivement le profil Pod Security `restricted` sur `app` après adaptation des images. Prépare des NetworkPolicies par sélecteur avec refus par défaut en entrée et en sortie. Autorise DNS TCP/UDP selon le chemin réel du cluster, frontend vers Gateway, Gateway vers les trois services, commandes vers stock, et le scraping depuis les collecteurs identifiés. Pour les services instrumentés, autorise les sorties nécessaires vers Entra et l’ingestion Application Insights. Azure CNI avec Cilium demande une configuration compatible pour les règles vers des endpoints externes. Valide les flux d’abord en environnement de lab et évite de supposer que `ipBlock` sélectionne les Pods. [Pod Security Standards](https://kubernetes.io/docs/concepts/security/pod-security-standards/) · [Azure CNI avec Cilium](https://learn.microsoft.com/en-us/azure/aks/azure-cni-powered-by-cilium)

## 2. Amorcer Argo CD

Depuis la VM d’administration et le contexte AKS, installe Argo CD dans `argocd` avec le chart et les valeurs relus. Laisse le serveur en `ClusterIP`. Épingle la version du chart dans le dossier de bootstrap et remplace ou désactive le compte admin initial après configuration des opérateurs.

```bash
helm repo add argo https://argoproj.github.io/argo-helm
helm repo update argo
helm upgrade --install argocd argo/argo-cd --namespace argocd \
  --create-namespace --version "$ARGOCD_CHART_VERSION" --wait
kubectl -n argocd get deploy,svc
```

Configure l’accès au dépôt privé avec un credential en lecture. Pour un dépôt GitHub privé, utilise par exemple une deploy key de lecture dédiée et la vérification de la clé SSH d’hôte. Stocke la clé source dans Key Vault et provisionne le credential du repo-server via un processus d’administration ou un mécanisme de synchronisation testé. Argo CD reconnaît les secrets du type `repository` dans son namespace. [Installation Argo CD](https://argo-cd.readthedocs.io/en/stable/operator-manual/installation/) · [Dépôts privés](https://argo-cd.readthedocs.io/en/stable/user-guide/private-repositories/)

Crée l’`AppProject` `microservices-dev` qui autorise uniquement le dépôt GitOps, le cluster local d’Argo CD et la destination `app`. Restreins les types de ressources au nécessaire et réserve le changement des projets et applications Argo aux administrateurs. L’Application `microservices-dev` suit `main`, le chemin `apps/microservices/overlays/dev` et la destination `https://kubernetes.default.svc`. Sur le premier déploiement, inspecte le rendu et lance une synchronisation manuelle. Après validation, active auto-sync, `selfHeal` et le pruning révisé par PR, avec la protection contre une application vide. [Projets Argo CD](https://argo-cd.readthedocs.io/en/stable/user-guide/projects/) · [Synchronisation automatique](https://argo-cd.readthedocs.io/en/stable/user-guide/auto_sync/)

Exemple de bootstrap à adapter avec l’URL SSH exacte utilisée pour le credential du dépôt. L’opérateur crée `app` avant la première synchronisation.

```yaml
apiVersion: argoproj.io/v1alpha1
kind: AppProject
metadata:
  name: microservices-dev
  namespace: argocd
spec:
  sourceRepos:
    - git@github.com:ORG/microservices-gitops.git
  destinations:
    - server: https://kubernetes.default.svc
      namespace: app
  clusterResourceWhitelist: []
  namespaceResourceWhitelist:
    - {group: apps, kind: Deployment}
    - {group: "", kind: Service}
    - {group: "", kind: ServiceAccount}
    - {group: networking.k8s.io, kind: NetworkPolicy}
    - {group: azmonitoring.coreos.com, kind: PodMonitor}
---
apiVersion: argoproj.io/v1alpha1
kind: Application
metadata:
  name: microservices-dev
  namespace: argocd
spec:
  project: microservices-dev
  source:
    repoURL: git@github.com:ORG/microservices-gitops.git
    targetRevision: main
    path: apps/microservices/overlays/dev
  destination:
    server: https://kubernetes.default.svc
    namespace: app
  syncPolicy:
    automated:
      enabled: false
      prune: true
      selfHeal: true
      allowEmpty: false
```

## 3. Promouvoir et vérifier le déploiement

1. Initialise l’overlay avec les digests du premier build Jenkins. Depuis un checkout du dépôt GitOps, utilise `kubectl kustomize apps/microservices/overlays/dev` et valide le rendu avec un dry-run serveur depuis la VM d’administration avant la première sync. Installe d’abord les dépendances de plateforme et CRD requises.
2. Protège `main` et exige vérification du rendu, revue du diff, association aux artefacts Jenkins et branche à jour. Fusionne une PR de promotion et suis l’application jusqu’à `Synced` et `Healthy` sur le commit attendu.
3. Depuis la VM d’administration, compare les images désirées et les Pod `imageID` au registre. Pour une image multiarchitecture, associe le manifeste résolu du nœud à l’index référencé.
4. Rejoue le flux métier via le frontend. Garde le tunnel Bastion de l’étape 08 ouvert. Depuis le poste, utilise `ssh -p 50022 -L 8080:127.0.0.1:8080 "$OPS_USER@127.0.0.1"`, puis lance le port-forward dans ce terminal. Sur le poste, exporte `BASE_URL=http://127.0.0.1:8080` et exécute [la recette locale](01_ARCHITECTURE_ET_DOCKER_COMPOSE.md#rejouer-la-recette-métier).

```bash
kubectl -n argocd get application microservices-dev \
  -o jsonpath='{.status.sync.revision}{" "}{.status.sync.status}{" "}{.status.health.status}{"\n"}'
kubectl -n app get deployments,pods,services
kubectl -n app get pods -o jsonpath='{range .items[*]}{.metadata.name}{" "}{.status.containerStatuses[*].imageID}{"\n"}{end}'
kubectl -n app port-forward svc/frontend-svc 8080:80
```

En cas d’`ImagePullBackOff`, distingue un digest absent, un échec DNS du registre et un défaut d’accès kubelet dans les événements du Pod. Pour un rollback avec synchronisation automatique, ouvre et fusionne une PR de revert vers les digests précédents, puis vérifie à nouveau la révision et le flux métier.

Suite · [11 — Observabilité Azure](11_OBSERVABILITE_AZURE.md)
