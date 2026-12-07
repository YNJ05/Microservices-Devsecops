# 06 — Durcissement DevSecOps et preuves

## Images et Pods applicatifs

- Les images de base Node.js 24 et Nginx sont épinglées par digest. Les builds appliquent les mises à jour Alpine disponibles. Jenkins peut vérifier le contenu produit avant sa promotion par digest.
- Les backends utilisent npm pour installer les dépendances verrouillées pendant le build. Le runtime lance Node directement. npm et npx sont retirés du système de fichiers du runtime.
- Nginx tourne en UID/GID `101` et écoute dans le conteneur sur `8080`. L’accès Compose reste sur `localhost:4000` et le Service Kubernetes frontend écoute sur `80`. Le PID et les fichiers temporaires Nginx sont écrits dans un volume `/tmp` dédié sous Kubernetes.
- Les cinq Pods de `app` utilisent des UID non root, `RuntimeDefault`, une racine en lecture seule, aucune capacité Linux supplémentaire et aucun montage automatique de jeton Kubernetes. Le namespace applique Pod Security `restricted:v1.37`. [Pod Security Standards](https://kubernetes.io/docs/concepts/security/pod-security-standards/)

Reconstruis les images avant de déployer les nouveaux manifests. Les tags locaux `devsecops/…:v1.1.0` permettent de distinguer cette version des images des étapes précédentes. Pour charger les images, suis [l’étape 02](02_KUBERNETES_ET_NAMESPACES.md).

## Vérifier les contrôles

| Contrôle | Preuve dans le lab |
| --- | --- |
| Audit des dépendances | Exécuter `npm audit --omit=dev --audit-level=high` sur chacun des quatre backends |
| Scan des images | Vérifier les cinq images avec le seuil `HIGH,CRITICAL` de Trivy. Le gate [Jenkins](../Jenkinsfile) empêche la publication si Trivy échoue |
| Admission | Demander un dry-run serveur d’un Pod non conforme et vérifier le rejet Pod Security |
| Runtime | Vérifier les UID, l’absence de jeton, la racine en lecture seule, les capacités effectives et le filtre seccomp des cinq Pods |
| Déploiement | Rejouer la commande en Compose puis en Kubernetes. La [recette de l’étape 03](03_GITOPS_CICD_ARGO_CD.md#résultats-du-lab) couvre la promotion et le retour au digest précédent |

Exemple de demande d’admission destinée à être rejetée. Elle ne crée aucun Pod.

```bash
kubectl --context=minikube -n app run cartops-admission-check \
  --image=devsecops/user-service:v1.1.0 --dry-run=server
```

## Tester les règles réseau avec Calico

Le [manifeste réseau](../k8s/security/network-policies.yaml) est une étape explicite pour les clusters avec un CNI qui applique les NetworkPolicies. Utilise un profil dédié quand le profil initial de Minikube tourne avec le CNI bridge. [NetworkPolicy dans Minikube](https://minikube.sigs.k8s.io/docs/handbook/network_policy/)

```bash
minikube start -p cartops-calico --driver=docker --container-runtime=docker --cni=calico
kubectl --context=cartops-calico -n kube-system rollout status daemonset/calico-node
```

Construis et charge les images `v1.1.0` dans ce profil, puis déploie `k8s/`, Prometheus et Jaeger. Vérifie d’abord la connectivité de référence. Applique ensuite les règles.

```bash
kubectl --context=cartops-calico apply --dry-run=server -f k8s/security/network-policies.yaml
kubectl --context=cartops-calico apply -f k8s/security/network-policies.yaml
kubectl --context=cartops-calico -n app get networkpolicy
```

Les règles refusent par défaut les entrées et sorties dans `app`. Elles autorisent le frontend vers la Gateway, la Gateway vers les trois backends, les commandes vers le stock, DNS, le scraping depuis Prometheus et l’envoi OTLP vers Jaeger. Le Service de la Gateway est interne. Les règles contrôlent les connexions et les ports, tandis que les routes HTTP conservent le comportement du lab.

Vérifie le parcours via Nginx, les quatre scrapes Prometheus, l’arrivée d’une trace Jaeger et le refus d’une connexion directe d’un Pod de test vers la Gateway. Pour isoler l’effet de la politique, utilise la même requête de santé depuis le même Pod avant et après l’application.

## Résultats dans le lab

| Contrôle | Résultat observé |
| --- | --- |
| Audit npm | Zéro détection `HIGH` ou `CRITICAL` sur chacun des quatre backends |
| Scan des images | Avant la correction, Trivy listait 20 détections `HIGH` par backend dans la copie de `tar` fournie avec npm. Après retrait de npm du runtime, les cinq images ont passé le seuil avec zéro `HIGH` ou `CRITICAL` |
| Admission et runtime | La création en dry-run du Pod non conforme a été rejetée. Les cinq déploiements du profil principal ont démarré avec les UID attendus, une racine en lecture seule, seccomp actif et aucun jeton API monté |
| Politiques réseau | Dans le profil Calico de test, la requête directe du Pod témoin vers la Gateway fonctionnait avant les règles et a expiré après leur application. Une commande légitime, les quatre scrapes Prometheus et la trace Jaeger ont réussi avec les règles actives |
| Recette métier | HTTP 201 et stock de `item3` de 200 à 198 sous Docker Compose, sous Minikube avec Pod Security et dans le profil Calico |

Le profil principal porte le durcissement des Pods. La preuve d’application des NetworkPolicies vient du profil Calico jetable.

## Continuer vers Azure

Le contrôle de publication par digest est déjà dans Jenkins. La protection de branche et les identités de publication sont à configurer pour le dépôt de livraison. Toute dérogation doit garder une justification et une expiration. Les étapes [09 — Jenkins et ACR](09_JENKINS_ACR.md) et [10 — Argo CD sur AKS](10_ARGOCD_AKS.md) détaillent ces contrôles dans Azure.

Les SBOM, la signature, la vérification à l’admission et les tests de charge sont des extensions. Pour présenter le projet, conserve les résultats mesurés avec leur périmètre de lab et la méthode utilisée.
