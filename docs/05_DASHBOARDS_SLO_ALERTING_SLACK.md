# Partie 5 : Tableaux de Bord SRE, Alerting Proactif & Notifications Slack
**Référence Rapport INPT :** Chapitre 2 — Sections 2.3.2 et 2.4 (Pages 31 à 35, Figures 2.18 & 2.19)

---

## 1. Ce qu'il faut faire d'après le rapport INPT

### A. Conception du Dashboard Grafana SRE (Section 2.3.2, Figures 2.17 & 2.18)
* **Objectif :** Unifier la supervision système et applicative sur un écran de contrôle unique.
* **Panels indispensables :**
  1. **Santé globale de l'infrastructure :** Utilisation CPU/Mémoire des nœuds du cluster via `node-exporter`.
  2. **Trafic applicatif en direct (RPS) :**
     ```promql
     sum(rate(http_requests_total{namespace="sre-lab"}[1m])) by (service)
     ```
  3. **Distribution des codes HTTP :** Ratio des statuts `200 OK` par rapport aux erreurs `4xx` et `5xx`.
  4. **Latence des requêtes :** Percentiles P50, P90 et P99 via les histogrammes Prometheus.
  5. **Métriques métier e-commerce :** Volume des commandes passées (`orders_total`) et niveau des stocks restants.

### B. Configuration d'Alertmanager & Grafana Unified Alerting (Section 2.4, Pages 33-34)
L'implémentation de la chaîne d'alerte se déroule en **4 étapes séquentielles précises** :

#### Étape 1 : Création de la Règle d'Alerte "Service Down"
* **Source de données :** Prometheus
* **Requête PromQL :**
  ```promql
  up{namespace="sre-lab"} < 1
  ```
* **Condition de déclenchement :** `WHEN last() OF B IS BELOW 1` (déclenchement dès qu'un service a une valeur `up` inférieure à 1).
* **Évaluation & Anti-flapping :** Évaluée toutes les `1m` et doit rester active pendant `for: 1m` afin d'éviter les fausses alertes lors des redémarrages normaux de pods.
* **Label obligatoire :** `severity = critical` (clé de voûte du routage d'alertes).

#### Étape 2 : Création du Point de Contact (Contact Point)
* **Intégration :** Slack (via *Incoming Webhook*).
* **Configuration :** Création d'une application sur le workspace Slack, génération d'une URL de Webhook sécurisée dédiée au canal `#all-monitoring`.
* **Validation :** Clic sur le bouton **"Test"** dans Grafana pour certifier la réception du ping de test sur Slack.

#### Étape 3 : Création de la Politique de Notification (Notification Policy)
* **Filtre (Matcher) :** `severity = critical`.
* **Destination :** Point de contact Slack créé à l'étape 2.
* **Logique :** *SI* alerte déclenchée *ET* `severity == critical` *ALORS* transmission immédiate sur Slack.

#### Étape 4 : Validation par Simulation de Panne (Chaos Engineering)
* **Crash volontaire de l'API Gateway :**
  ```bash
  kubectl scale deployment api-gateway -n sre-lab --replicas=0
  ```
* **Résultat observé (Figure 2.19) :**
  * L'alerte passe à l'état `Pending` puis `Firing`.
  * Un message d'alerte rouge apparaît sur le canal Slack `#all-monitoring` indiquant l'indisponibilité de l'API Gateway.
* **Rétablissement du service :**
  ```bash
  kubectl scale deployment api-gateway -n sre-lab --replicas=1
  ```
  * Envoi automatique d'une notification verte `[RESOLVED]` sur Slack confirmant le retour à la normale.

---

## 2. Ce que nous allons faire qui matche notre démarche

1. **Dashboard déclaratif prêt à importer (`dashboards/sre-ecommerce-dashboard.json`) :**
   * Structure JSON standardisée intégrant les métriques précises exposées par notre code (`http_requests_total`, `orders_total`, `inventory_stock_level_total`).
   * Importable en 1 commande ou provisionné automatiquement au démarrage de Grafana.
2. **Alerte déclarative Kubernetes (`k8s/monitoring/alert-rules.yaml`) :**
   * Formalisation sous forme de ressource Kubernetes `PrometheusRule` (spécification standard Prometheus Operator) :
     ```yaml
     apiVersion: monitoring.coreos.com/v1
     kind: PrometheusRule
     metadata:
       name: sre-lab-alerts
       namespace: monitoring
       labels:
         role: alert-rules
     spec:
       groups:
         - name: sre-ecommerce.rules
           rules:
             - alert: ServiceDown
               expr: up{namespace="sre-lab"} < 1
               for: 1m
               labels:
                 severity: critical
               annotations:
                 summary: "Service K8s {{ $labels.instance }} injoignable"
                 description: "Le microservice {{ $labels.service }} dans le namespace sre-lab est tombé depuis plus d'une minute."
     ```
3. **Script de démonstration de Chaos Engineering (`scripts/test-alert-slack.sh`) :**
   * Script automatisé qui met à l'échelle un service à 0 réplique, temporise pendant la durée de confirmation d'Alertmanager, vérifie l'alerte et rétablit le service.

---

## 3. Ce que nous allons ajouter pour améliorer le projet (Valeur Carrière / DevSecOps)

| Amélioration | Pourquoi c'est supérieur au rapport | Impact Recruteur / Entreprise |
| :--- | :--- | :--- |
| **SLO / SLI formels & Error Budget Burn Rate** | Le rapport alerte uniquement quand un service est complètement mort (`up == 0`). En entreprise, on alerte quand le budget d'erreur se consume (ex: > 1% d'erreurs 5xx sur 15 min ou P95 > 250ms). | **Niveau Ingénieur SRE Senior :** Application exacte des principes du *Google SRE Book*. |
| **Runbook / Playbook Links dans l'alerte Slack** | L'alerte Slack du rapport affiche juste le nom du pod. Nous ajoutons un lien cliquable `runbook_url: "https://wiki.company.com/sre/recovery-gateway"` directement dans le payload du webhook. | **SRE MTTR Reduction :** Permet à l'ingénieur d'astreinte de résoudre l'incident à 3h du matin en suivant la procédure documentée sans paniquer. |
| **Inhibition d'alertes en cascade (Alert Inhibition)** | Si l'API Gateway tombe, inutile d'envoyer 50 alertes pour tous les services situés derrière elle. Nous configurons une règle d'inhibition dans Alertmanager pour supprimer les alertes dépendantes. | **Prévention de l'Alert Fatigue :** Évite que les canaux de communication de crise ne soient submergés de spam. |
| **Multi-routing dynamique (Slack + PagerDuty)** | Routage différencié : `severity: warning` vers Slack `#monitoring-dev` en journée, `severity: critical` vers PagerDuty (appel vocal d'astreinte 24/7). | **Résilience Enterprise :** Modèle d'astreinte standard des entreprises de haute technologie. |
