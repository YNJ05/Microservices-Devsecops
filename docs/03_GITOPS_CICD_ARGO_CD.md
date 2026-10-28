# Partie 3 : Boucle GitOps (CI/CD Automatisée) avec Azure DevOps, GitHub Actions & Argo CD
**Référence Rapport INPT :** Chapitre 2 — Sections 2.2.3 et 2.3 (Pages 22 à 27, Listings 2.3 & 2.4, Figures 2.9 & 2.10)

---

## 1. Ce qu'il faut faire d'après le rapport INPT

### A. Philosophie de la Boucle GitOps (Section 2.2.3, Page 22)
* L'objectif est de concevoir un flux de travail continu où toute modification de code applicatif déclenche automatiquement :
  1. La compilation et le packaging sous forme d'image Docker.
  2. Le push vers un registre de conteneurs (Docker Hub / Azure Container Registry).
  3. La mise à jour automatisée de la déclaration d'infrastructure (les manifestes Git).
  4. La synchronisation automatique par l'opérateur GitOps (Argo CD) sur le cluster Kubernetes.

### B. Pipeline d'Intégration Continue (CI) avec Azure DevOps (Listing 2.3, Page 23)
* Un fichier de pipeline YAML distinct par microservice déclenché par modification de chemin (`paths.include : api-gateway/*`).
* **Deux étapes séquentielles obligatoires :**
  1. **Stage `Build` (Job `Build`) :**
     * Utilisation de l'agent `ubuntu-latest`.
     * Tâche `Docker@2` pour builder et pusher l'image avec un tag unique basé sur l'identifiant de build : `$(Build.BuildId)` (évite le piège du cache `:latest` documenté au Chapitre 3).
  2. **Stage `Update` (Job `Update Manifest in Git`) :**
     * Dépendance stricte `dependsOn: Build`.
     * Exécution d'un script shell `Scripts/UpdateK8sManifests.sh` via la tâche `ShellScript@2`.
     * Passage d'arguments : `$(serviceName) $(imageRepository) $(tag)`.
     * Injection sécurisée d'un Personal Access Token (PAT) via la variable secrète `GITHUB_TOKEN`.

### C. Script d'automatisation des manifestes `UpdateK8sManifests.sh` (Listing 2.4, Page 24)
* Automatise la transition CI vers GitOps :
  * Clone superficiel du dépôt Git (`git clone --depth 1`).
  * Configuration du bot Git (`git config user.name "Azure DevOps CI"` et email `ci-bot@dev.azure.com`).
  * Modification dynamique du tag d'image dans le manifeste Kubernetes cible (`k8s/<service-name>-deployment.yaml`) grâce à une commande `sed` :
    ```bash
    sed -i "s|image: .*|image: $IMAGE_NAME:$IMAGE_TAG|g" "$MANIFEST_FILE"
    ```
  * `git add`, `git commit -m "CI: Update $SERVICE_NAME image to $IMAGE_NAME:$IMAGE_TAG"` et `git push`.
  * Nettoyage du répertoire temporaire `/tmp/temp_repo`.

### D. Déploiement Continu (CD) GitOps avec Argo CD (Section 2.3, Page 26)
* **Installation d'Argo CD :**
  * Déployé dans un namespace dédié et isolé `argocd` :
    ```bash
    kubectl apply -n argocd -f https://raw.githubusercontent.com/argoproj/argo-cd/stable/manifests/install.yaml
    ```
* **Configuration de l'entité `Application` Argo CD (Figure 2.10) :**
  * **Source :** URL du dépôt Git et chemin pointant vers le dossier des manifestes (`k8s`).
  * **Destination :** Cluster local (`https://kubernetes.default.svc`) et namespace de destination applicatif (`sre-lab`).
  * **Sync Policy :** `Automated` (sync automatique dès détection d'un commit dans le repo Git).
* **Boucle fermée :** Lorsque le script CI push le nouveau tag d'image dans Git, Argo CD détecte la différence entre l'état souhaité (Git) et l'état réel (cluster) et déclenche un rolling update sans aucune action manuelle.

---

## 2. Ce que nous allons faire qui matche notre démarche

1. **Dualité Azure DevOps + GitHub Actions :**
   * Pour être fidèle à 100% au rapport, nous documentons et fournissons le fichier Azure DevOps `azure-pipelines-api-gateway.yml` (Listing 2.3).
   * En complément, nous fournissons l'équivalent moderne natif `.github/workflows/ci-cd-pipeline.yml` permettant d'exécuter la boucle complète directement sur GitHub sans infrastructure Azure tierce.
2. **Script de mise à jour sécurisé `scripts/update-k8s-manifests.sh` :**
   * Reprise intégrale de la logique du Listing 2.4 en ajoutant des gardes-fous :
     * Vérification de l'existence préalable du fichier manifeste.
     * Gestion propre du token d'authentification sans fuite dans les logs CI.
3. **Manifeste déclaratif Argo CD (`k8s/argocd/application-sre-lab.yaml`) :**
   * Au lieu de configurer l'application uniquement en mode "clic-bouton" dans l'UI Argo CD (Figure 2.10), nous formalisons la ressource Kubernetes native `Application` :
     ```yaml
     apiVersion: argoproj.io/v1alpha1
     kind: Application
     metadata:
       name: sre-ecommerce-app
       namespace: argocd
     spec:
       project: default
       source:
         repoURL: https://github.com/votre-compte/DevSecOps.git
         targetRevision: HEAD
         path: k8s
       destination:
         server: https://kubernetes.default.svc
         namespace: sre-lab
       syncPolicy:
         automated:
           prune: true
           selfHeal: true
         syncOptions:
           - CreateNamespace=true
     ```

---

## 3. Ce que nous allons ajouter pour améliorer le projet (Valeur Carrière / DevSecOps)

| Amélioration | Pourquoi c'est supérieur au rapport | Impact Recruteur / Entreprise |
| :--- | :--- | :--- |
| **Pipeline DevSecOps Security Gate (Trivy Scan)** | Le pipeline du rapport build et push aveuglément. Nous insérons un scan de vulnérabilités `trivy image --exit-code 1 --severity CRITICAL` qui bloque le pipeline en cas de faille majeure. | **Sécurité Shift-Left :** 100% requis dans les grandes banques et fintechs pour respecter les normes DevSecOps ISO/IEC 27001 et PCI-DSS. |
| **Argo CD `selfHeal` & `prune`** | Le rapport active seulement `automated`. Avec `selfHeal: true`, si quelqu'un modifie manuellement un pod via `kubectl edit`, Argo CD rétablit automatiquement l'état Git en moins de 10 secondes. | **Gouvernance & Conformité :** Éradication totale du "Configuration Drift" (dérive de configuration non tracée). |
| **Signature d'Image Cryptographique (Cosign / Sigstore)** | L'image est signée numériquement lors de la CI. Le cluster rejette tout conteneur dont la signature ne provient pas de la CI officielle. | **Software Supply Chain Security :** Protection contre les attaques de substitution d'images (standard NIST SSDF & Executive Order 14028). |
| **Kustomize au lieu de `sed -i`** | Remplacer la substitution regex brute `sed` (fragile si la structure YAML change) par la commande native `kustomize edit set image ...`. | **Standard Industriel :** Évite les corruptions accidentelles de manifestes en production. |
