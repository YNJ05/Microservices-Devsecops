# Partie 6 : DevSecOps Avancé, Sécurité Cloud-Native & Valorisation Carrière / CV
**Référence :** Synthèse comparative des exigences industrielles SRE / DevSecOps vs. Chapitre 3 du Rapport INPT (Perspectives d'évolution, Page 36).

---

## 1. Ce qu'il faut faire d'après le rapport INPT (Analyse des Limites)

Le rapport de l'INPT réussit brillamment l'implémentation de la chaîne GitOps (Azure DevOps + Argo CD) et de la stack d'observabilité (PLG + Jaeger). Cependant, le Chapitre 3 (*Conclusion et Perspectives*, Page 36) pointe lui-même plusieurs axes d'amélioration critiques qui distinguent un projet de laboratoire académique d'une plateforme de production d'entreprise :
1. **Absence d'audit de sécurité automatisé :** Aucune vérification des vulnérabilités (CVEs) dans les images de base `node:latest` ni dans les packages npm tiers.
2. **Exécution des conteneurs en root :** Les conteneurs du rapport s'exécutent avec l'UID 0 (root), présentant un risque d'évasion de conteneur (*container breakout*).
3. **Absence de politiques d'admission (Policy-as-Code) :** Rien n'empêche un développeur de déployer un pod sans limites de ressources CPU/RAM, ce qui peut paralyser le nœud (*Noisy Neighbor problem*).
4. **Gestion des secrets en clair :** Utilisation de variables d'environnement en texte brut pour les tokens et secrets dans les manifestes K8s.
5. **Absence de tests de charge automatisés :** Le trafic dans le rapport est généré manuellement par des clics dans l'UI ou des boucles curl simples.

---

## 2. Ce que nous allons faire qui matche notre démarche

Nous apportons un ensemble d'outils et de scripts concrets pour transformer ce projet en vitrine d'ingénierie logicielle d'élite :

### A. Pipeline de Sécurité Shift-Left (Scan Trivy & Audit)
* Script automatisé `scripts/security-scan.sh` :
  ```bash
  #!/usr/bin/env bash
  set -euo pipefail
  echo "🔍 [1/3] Audit des dépendances applicatives npm..."
  npm audit --production

  echo "🛡️ [2/3] Analyse statique des Dockerfiles (Hadolint)..."
  hadolint api-gateway/Dockerfile order-service/Dockerfile

  echo "🚨 [3/3] Scan des vulnérabilités d'image conteneur (Trivy)..."
  trivy image --severity HIGH,CRITICAL --exit-code 1 api-gateway:local
  ```

### B. Admission Control avec Kyverno (Policy-as-Code)
* Manifeste `k8s/security/kyverno-cluster-policies.yaml` :
  * **Règle 1 :** Rejet obligatoire de tout déploiement contenant le tag d'image `:latest`.
  * **Règle 2 :** Obligation stricte de déclarer `readinessProbe` et `livenessProbe` sur tous les pods de `sre-lab`.
  * **Règle 3 :** Imposition du drapeau `runAsNonRoot: true`.

### C. Test de Charge Haute Performance avec K6
* Script de tir de charge `scripts/load-test-k6.js` simulant 100 utilisateurs virtuels concurrents générant du trafic e-commerce aléatoire pour valider les dashboards Grafana et tester la scalabilité du cluster.

---

## 3. Ce que nous allons ajouter pour valoriser votre Carrière et votre CV

Ce projet est un atout décisif pour décrocher des postes prestigieux : **Ingénieur DevOps**, **Site Reliability Engineer (SRE)**, **Cloud Security Engineer** ou **Plateform Engineer**.

### A. Comment pitcher ce projet sur votre CV

Voici la formulation d'impact recommandée (formule Google XYZ : *Accomplished [X] as measured by [Y] by doing [Z]*) :

> **Projet : Plateforme E-Commerce Cloud-Native : Automatisation GitOps, Observabilité SRE Complète & Sécurité DevSecOps**
> * **Architecture & Orchestration :** Conception et découpage d'une architecture microservices résiliente (5 services) orchestrée sur Kubernetes avec isolation réseau stricte par Namespaces et CoreDNS FQDN.
> * **Boucle GitOps & CI/CD :** Implémentation d'un pipeline d'intégration continue automatisé (Azure DevOps / GitHub Actions) avec build immuable `Build.BuildId`, mise à jour automatique des manifestes Git via script shell et déploiement continu pull-based via **Argo CD** (politiques *selfHeal* et *auto-prune* anti-drift).
> * **Observabilité Totale (Les 3 Piliers) :** Déploiement de la stack **PLG** (Prometheus, Loki, Grafana) et traçage distribué **Jaeger** via Helm. Instrumentation applicative fine via **OpenTelemetry** et **prom-client** pour les métriques de latence, trafic, saturation et compteurs métier.
> * **SRE & Proactive Alerting :** Création d'alertes Prometheus/Alertmanager multi-critères avec corrélation directe vers un webhook **Slack** (`#all-monitoring`). Validation par scénarios de Chaos Engineering (simulation de panne et restauration automatique avec calcul du MTTR).
> * **DevSecOps Hardening :** Sécurisation de la supply chain logicielle : conteneurs non-root (UID 1000), scanning de vulnérabilités CVE via **Trivy**, et politiques d'admission Kubernetes **Kyverno**.

---

### B. Mots-clés stratégiques pour passer les filtres ATS (Applicant Tracking System)
`Kubernetes (K8s)`, `Docker`, `GitOps`, `Argo CD`, `Prometheus`, `Grafana`, `Loki`, `Promtail`, `Jaeger`, `OpenTelemetry (OTel)`, `Alertmanager`, `Azure DevOps`, `GitHub Actions`, `DevSecOps`, `Trivy`, `Site Reliability Engineering (SRE)`, `SLI/SLO`, `MTTR/MTTD`, `Microservices Node.js`, `Linux`, `Bash Scripting`.

---

### C. Réponses modèles aux questions pièges des recruteurs techniques

#### Question 1 : *"Pourquoi avoir choisi une approche GitOps Pull-based (Argo CD) plutôt qu'un déploiement Push-based classique depuis le pipeline CI ?"*
> **Réponse modèle :**
> *"L'approche push-based traditionnelle oblige à exposer les clés d'accès administrateur du cluster Kubernetes (kubeconfig) à l'intérieur du runner CI, créant un risque de sécurité majeur en cas de compromission du pipeline. Avec Argo CD (pull-based), l'opérateur s'exécute à l'intérieur du cluster et interroge Git comme unique source de vérité. Le cluster n'a besoin d'aucun port entrant ouvert vers la CI. De plus, Argo CD surveille en continu le 'Configuration Drift' : si un administrateur modifie manuellement un pod via kubectl, Argo CD détecte la divergence et restaure immédiatement la configuration Git grâce à son moteur de self-healing."*

#### Question 2 : *"Dans votre stack d'observabilité, pourquoi avoir utilisé Loki plutôt qu'une stack Elasticsearch / Logstash / Kibana (ELK) ?"*
> **Réponse modèle :**
> *"Dans notre cluster, la stack ELK aurait été excessivement lourde en consommation mémoire et CPU car Elasticsearch indexe l'intégralité du texte des logs. Grafana Loki adopte la philosophie de Prometheus : il n'indexe que les métadonnées et labels Kubernetes (namespace, pod, container). Le contenu brut du log est compressé et stocké dans des chunks. Cela réduit l'empreinte mémoire de plus de 80%, simplifie grandement l'exploitation opérationnelle avec Promtail, et permet d'utiliser Grafana comme interface unique pour croiser directement métriques PromQL, logs LogQL et traces Jaeger."*

#### Question 3 : *"Comment avez-vous résolu le problème des pods qui ne mettaient pas à jour leur instrumentation après un nouveau déploiement ?"*
> **Réponse modèle :**
> *"C'est un piège classique rencontré lors des tests avec le tag `:latest`. Kubernetes applique une politique `imagePullPolicy: IfNotPresent` par défaut si le tag n'est pas strict. Le nœud local conservait donc la couche d'image sans le hook OpenTelemetry `tracing.js`. Nous avons éliminé ce problème à la racine en bannissant `:latest` et en intégrant dans la CI un taggage dynamique et immuable basé sur `Build.BuildId`. Chaque déploiement force ainsi Kubernetes à instancier exactement la version validée par le pipeline."*
