# 03 — Jenkins et Argo CD en local

## Installer et tester la CI

Le [pipeline local](../Jenkinsfile) est prévu pour un agent Linux avec Bash, Git, npm, Docker et Trivy. Dans Jenkins, crée un job Multibranch Pipeline qui lit ce dépôt. Installe Pipeline, Declarative Pipeline, Git, Credentials Binding, AnsiColor, Timestamper et Workspace Cleanup. Lance d’abord un build sans credentials de publication.

| Exécution | Paramètres | Résultat attendu |
| --- | --- | --- |
| Validation | `SERVICE_NAME=api-gateway`, `RUN_TRIVY_SCAN=true`, `PUSH_IMAGE=false`, `UPDATE_GITOPS=false` | Audit npm, construction et scan local |
| Publication | `PUSH_IMAGE=true`, `RUN_TRIVY_SCAN=true`, depuis le job `main` | Push Docker Hub via `dockerhub-id` et récupération du digest |
| Promotion | `UPDATE_GITOPS=true` avec publication et scan activés | Préparation d’une branche de revue via `gitops-github-id` |

Pour publier, adapte `DOCKER_USER` si tu utilises une autre organisation Docker Hub, puis ajoute un jeton limité au registre de test. Le pipeline exige le job Multibranch de `main` et un scan Trivy pour toute publication. En cas d’échec du scan, conserve le rapport, corrige la dépendance ou l’image de base, puis relance Jenkins.

## Préparer la promotion

Après le push, Jenkins lit le digest publié pour chaque image. Le [script de promotion](../scripts/update-k8s-manifests.sh) reçoit des paires service et référence `registre/namespace/service@sha256:…`. Il vérifie les noms, les digests, les doublons et les manifests de tout le lot avant d’écrire. Il modifie uniquement la valeur `image:` des conteneurs ciblés.

Le pipeline compare le commit construit à la tête de `main` sur `origin`. Il pousse ensuite son commit sur `gitops/<tag>-<service>`. Ouvre une pull request depuis cette branche et vérifie les digests dans le diff. La fusion repasse ensuite par les protections habituelles de `main`.

## Amorcer Argo CD

1. Installe Argo CD dans le namespace `argocd` du cluster Minikube avec un chart ou un manifeste de version épinglée. Vérifie le contexte Kubernetes avant l’installation. [Installation Argo CD](https://argo-cd.readthedocs.io/en/stable/operator-manual/installation/)
2. Vérifie `repoURL` et `targetRevision` dans [l’application locale](../k8s/argocd/application.yaml). Le [projet cartops-local](../k8s/argocd/project.yaml) doit autoriser exactement cette URL. Il limite la destination au namespace `app` du cluster local et autorise les types Namespace, Deployment et Service utilisés par les manifests. Pour un dépôt privé, configure un accès en lecture limité au dépôt et vérifie la clé d’hôte si tu utilises SSH. [Dépôts privés Argo CD](https://argo-cd.readthedocs.io/en/stable/user-guide/private-repositories/)
3. Pousse une branche ou fusionne une PR qui rend toutes les images nécessaires accessibles au cluster. Pour un registre privé, configure l’accès au pull. À partir de ce point, laisse Argo CD gérer les ressources de l’application locale.
4. Applique la définition de l’Application et vérifie la révision, puis rejoue la recette métier.

```bash
kubectl --context=minikube apply -f k8s/argocd/project.yaml
kubectl --context=minikube apply -f k8s/argocd/application.yaml
kubectl --context=minikube -n argocd get application microservices-app
kubectl --context=minikube -n argocd describe application microservices-app
```

Vérifie `Synced` et `Healthy` pour le SHA de la fusion, puis l’image du Pod réellement démarré. Après une promotion de test, utilise une PR de revert pour revenir au digest précédent. `selfHeal` rétablit les écarts sur les ressources gérées. `prune` supprime les ressources retirées de Git et demande une revue attentive du diff. [Synchronisation automatique Argo CD](https://argo-cd.readthedocs.io/en/stable/user-guide/auto_sync/)

## Résultats du lab

- **Jenkins 2.580.3** a construit le frontend. Pour l’API Gateway, `npm audit` et le build Docker ont réussi. Un job sans contexte Multibranch `main` a été refusé avant la publication.
- **Trivy 0.76.2** a bloqué le premier build du frontend sur 13 détections `HIGH` dans les paquets Alpine. Après ajout de `apk upgrade --no-cache` dans le Dockerfile du frontend, le même scan Jenkins a relevé zéro détection `HIGH` ou `CRITICAL`.
- **Promotion Git** testée sur un dépôt local. Un lot invalide a été rejeté avant toute modification. Un lot valide a créé une branche de revue et `main` a conservé sa révision jusqu’à la fusion.
- **Argo CD Core 3.6.4** a synchronisé le digest initial du frontend, puis le nouveau digest après fusion du lot de test dans `main`. La branche de revue seule a laissé le digest initial en service. Après un changement manuel, `selfHeal` a ramené le frontend à une réplique. Le revert Git a restauré le digest initial. Les trois révisions ont atteint `Synced` et `Healthy`, avec vérification du digest dans le Pod.
- **Recette métier après rollback** réussie via Nginx. La commande a renvoyé HTTP 201 et le stock `item3` est passé de 198 à 196.

Le test Argo CD a utilisé un dépôt et un registre internes au profil Minikube. La recette avec les credentials Docker Hub et GitHub reste à faire sur le job Multibranch du projet.

Pour Azure, suis [Jenkins vers ACR](09_JENKINS_ACR.md) et [Argo CD sur AKS](10_ARGOCD_AKS.md).
