# Partie 3 : Boucle GitOps (CI/CD Automatisée) avec Jenkins, Azure DevOps & Argo CD
**Référence Rapport INPT :** Chapitre 2 — Sections 2.2.3 et 2.3 (Pages 22 à 27, Listings 2.3 & 2.4, Figures 2.9 & 2.10)

---

## 1. Ce qu'il faut faire d'après le rapport INPT

### A. Philosophie de la Boucle GitOps (Section 2.2.3, Page 22)
* L'objectif est de concevoir un flux de travail continu où toute modification de code applicatif déclenche automatiquement :
  1. La compilation et le packaging sous forme d'image Docker.
  2. Le push vers un registre de conteneurs (Docker Hub / Registre privé).
  3. La mise à jour automatisée de la déclaration d'infrastructure (les manifestes Git).
  4. La synchronisation automatique par l'opérateur GitOps (Argo CD) sur le cluster Kubernetes.

### B. Pipeline d'Intégration Continue (CI) du Rapport (Listing 2.3, Page 23)
* Un pipeline orchestré avec deux étapes séquentielles obligatoires :
  1. **Stage `Build` :**
     * Tâche Docker pour builder et pusher l'image avec un tag unique basé sur l'identifiant de build (`BUILD_NUMBER` / `Build.BuildId`) pour éliminer le piège du cache `:latest`.
  2. **Stage `Update` :**
     * Exécution d'un script shell automatisé mettant à jour le tag d'image dans les manifestes Kubernetes déclaratifs (`k8s/`).

### C. Script d'automatisation des manifestes `UpdateK8sManifests.sh` (Listing 2.4, Page 24)
* Automatise la transition CI vers GitOps :
  * Modification dynamique du tag d'image dans le manifeste Kubernetes cible (`k8s/<service-name>-deployment.yaml`) grâce à une commande `sed` :
    ```bash
    sed -i "s|image: .*|image: $IMAGE_NAME:$IMAGE_TAG|g" "$MANIFEST_FILE"
    ```
  * `git add`, `git commit` et `git push` pour faire remonter le changement vers la branche `main`.

### D. Déploiement Continu (CD) GitOps avec Argo CD (Section 2.3, Page 26)
* **Installation d'Argo CD :** Déployé dans son namespace isolé `argocd`.
* **Configuration de l'entité `Application` Argo CD (Figure 2.10) :**
  * **Source :** Dépôt Git et chemin pointant vers le dossier des manifestes (`k8s`).
  * **Destination :** Cluster local (`https://kubernetes.default.svc`) et namespace applicatif (`app`).
  * **Sync Policy :** `Automated` avec `selfHeal: true` et `prune: true`.

---

## 2. Ce que nous faisons qui matche notre démarche : Pipeline Jenkins

Nous implémentons la CI avec **Jenkins** via un fichier déclaratif `Jenkinsfile` à la racine du dépôt :

### A. Exécuter le pipeline Jenkins

L'agent Linux doit avoir Git, Bash, npm, Docker et Trivy. Utiliser la branche `main` pour le job de publication. Jenkins accède au dépôt `origin` en HTTPS avec l'outil Git nommé `Default`.

| Mode | `RUN_TRIVY_SCAN` | `PUSH_IMAGE` | `UPDATE_GITOPS` |
| :--- | :---: | :---: | :---: |
| Vérifier et construire (par défaut) | true | false | false |
| Publier une image validée | true | true | false |
| Publier et préparer la promotion | true | true | true |

Choisir `SERVICE_NAME=api-gateway` pour le premier passage. Jenkins audite les dépendances npm livrées par les backends et scanne les images avec Trivy. Un échec du scan, de la publication ou de la lecture du digest arrête le pipeline. Le mode de publication utilise `dockerhub-id` (utilisateur et jeton Docker Hub). Le mode de promotion utilise aussi `gitops-github-id` (utilisateur et jeton GitHub autorisé à pousser une branche).

### B. Promouvoir les images revues dans Git

Le script `scripts/update-k8s-manifests.sh` reçoit des paires service et image résolue par digest. Il valide les références avant de modifier les manifests locaux. Jenkins utilise le digest renvoyé par Docker Hub après le push.

Jenkins pousse les modifications sur une branche `gitops/…`. Ouvrir une pull request depuis la branche indiquée par le job et vérifier les digests dans le diff. Une fois la PR fusionnée dans `main`, vérifier dans Argo CD que `microservices-app` est `Synced` et `Healthy` pour la bonne révision, puis valider le flux de commande dans le namespace `app`.

---

## 3. Ce que nous ajoutons pour améliorer le projet (Valeur Carrière / DevSecOps)

| Amélioration | Pourquoi c'est supérieur au rapport | Impact Recruteur / Entreprise |
| :--- | :--- | :--- |
| **Pipeline Jenkins as Code (`Jenkinsfile`)** | Le rapport utilise Azure DevOps. Jenkins reste l'outil d'orchestration CI le plus répandu en entreprise et sur site (On-Premise / Hybrid Cloud). | **Standard Industriel :** Maîtrise des pipelines déclaratifs Groovy très recherchée sur le marché. |
| **Contrôle Trivy bloquant** | Jenkins scanne l'image construite localement et bloque la publication en cas de vulnérabilité `HIGH` ou `CRITICAL`. | GitOps référence le digest d'une image publiée après le scan. |
| **Argo CD `selfHeal` & `prune`** | Le rapport active seulement `automated`. Avec `selfHeal: true`, si quelqu'un modifie manuellement un pod via `kubectl edit`, Argo CD rétablit automatiquement l'état Git en moins de 10 secondes. | **Gouvernance & Conformité :** Éradication totale du "Configuration Drift" (dérive de configuration non tracée). |
| **Gestion des Secrets SSH pour Dépôt Privé** | Le rapport utilise un Personal Access Token. Nous utilisons une clé SSH Ed25519 montée dans un secret Kubernetes nativement reconnu par Argo CD. | **Sécurité Défensive :** Chiffrement asymétrique sans risque d'expiration de token PAT. |
