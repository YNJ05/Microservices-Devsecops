# Documentation Officielle du Projet SRE, GitOps & DevSecOps
**Base de Référence :** Rapport Technique INPT — *Cycle de vie DevOps complet : Intégration, Déploiement GitOps et Observabilité totale d'une application microservices* (Zakarya Belaid & Adil El Hihi, sous la direction de Hassan El Farssi).

---

## 🧭 Structure et Organisation de la Documentation

La documentation technique est découpée en **6 dossiers thématiques**, chacun structuré selon notre méthodologie tripartite rigoureuse :
1. **Section 1 : Ce qu'il faut faire d'après le rapport INPT** (Exigences académiques, listings, commandes et captures officielles).
2. **Section 2 : Ce que nous allons faire qui matche notre démarche** (Implémentation concrète, scripts, fichiers du dépôt et adaptations).
3. **Section 3 : Ce que nous ajoutons pour améliorer le projet** (Sécurité DevSecOps, standards industriels et valorisation pour les entretiens techniques).

---

## 📚 Sommaire des Fichiers de Documentation

| Fichier | Titre de la Phase | Référence Rapport INPT | Statut |
| :--- | :--- | :--- | :--- |
| 🗺️ [ROADMAP_SRE_DEVOPS_PROJECT.md](file:///home/yassin/Downloads/Code/INE3/DevSecOps/docs/ROADMAP_SRE_DEVOPS_PROJECT.md) | **Feuille de Route Globale & Audit** | Vue d'ensemble Chapitres 1, 2, 3 | ✅ Validé |
| 📄 [01_ARCHITECTURE_ET_DOCKER_COMPOSE.md](file:///home/yassin/Downloads/Code/INE3/DevSecOps/docs/01_ARCHITECTURE_ET_DOCKER_COMPOSE.md) | **Partie 1 : Architecture des Microservices & Docker Compose** | Chapitre 2 — Sections 2.1.1 à 2.1.4 (pp. 13-20) | ✅ Validé & Testé |
| 📄 [02_KUBERNETES_ET_NAMESPACES.md](file:///home/yassin/Downloads/Code/INE3/DevSecOps/docs/02_KUBERNETES_ET_NAMESPACES.md) | **Partie 2 : Déploiement Kubernetes & Isolation par Namespaces** | Chapitre 2 — Sections 2.2.1 et 2.2.2 (pp. 20-23) | 📋 Documenté & Prêt |
| 📄 [03_GITOPS_CICD_ARGO_CD.md](file:///home/yassin/Downloads/Code/INE3/DevSecOps/docs/03_GITOPS_CICD_ARGO_CD.md) | **Partie 3 : Boucle GitOps (CI/CD) avec Azure DevOps, GitHub Actions & Argo CD** | Chapitre 2 — Sections 2.2.3 et 2.3 (pp. 22-27) | 📋 Documenté & Prêt |
| 📄 [04_OBSERVABILITE_PLG_JAEGER.md](file:///home/yassin/Downloads/Code/INE3/DevSecOps/docs/04_OBSERVABILITE_PLG_JAEGER.md) | **Partie 4 : Observabilité Totale (Stack PLG + Jaeger Tracing)** | Chapitre 2 — Sections 2.3.1 et 2.3.2 (pp. 27-37) | 📋 Documenté & Prêt |
| 📄 [05_DASHBOARDS_SLO_ALERTING_SLACK.md](file:///home/yassin/Downloads/Code/INE3/DevSecOps/docs/05_DASHBOARDS_SLO_ALERTING_SLACK.md) | **Partie 5 : Tableaux de Bord SRE, Alerting Proactif & Slack** | Chapitre 2 — Section 2.4 (pp. 37-43) | 📋 Documenté & Prêt |
| 📄 [06_BONUS_CARRIERE_ET_DEVSECOPS.md](file:///home/yassin/Downloads/Code/INE3/DevSecOps/docs/06_BONUS_CARRIERE_ET_DEVSECOPS.md) | **Partie 6 : DevSecOps Avancé, Trivy, Kyverno & Valorisation CV/Carrière** | Chapitre 3 — Perspectives (pp. 35-36) + Marché Tech | 💎 Bonus Carrière |

---

## ⚡ État Actuel d'Exécution & Commandes de Validation

À ce stade du projet, nous nous sommes arrêtés à la fin de la **Partie 1 (Validation Docker Compose)** conformément aux consignes :
* Tous les microservices tournent en conteneurs isolés via `docker compose up -d`.
* Le frontend épuré style **Apple Dark Mode** (Ubuntu Sans) est en ligne sur `http://localhost:4000`.
* L'API Gateway est accessible sur `http://localhost:8000`.
* Les endpoints d'observabilité `/healthz` et `/metrics` sont actifs et instrumentés sur les 4 microservices backend.

### Pour vérifier l'état du projet en 1 seconde :
```bash
# Vérification des conteneurs en cours d'exécution
docker compose ps

# Exécution de la suite de tests automatisée (7 tests de santé et de flux inter-services)
./test-flow.sh
```
