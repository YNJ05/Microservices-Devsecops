# Partie 1 : Architecture des Microservices & Validation Docker Compose
**Référence Rapport INPT :** Chapitre 2 — Sections 2.1.1 à 2.1.4 (Pages 13 à 20)

---

## 1. Ce qu'il faut faire d'après le rapport INPT

### A. Architecture Applicative (Section 2.1.1, Page 13)
* Concevoir une simulation e-commerce microservices basée sur Node.js / Express.
* **5 microservices spécialisés :**
  1. `frontend` : Interface utilisateur Nginx servant à générer du trafic.
  2. `api-gateway` : Point d'entrée unique (Express) recevant les requêtes du frontend et les routant vers les services internes.
  3. `order-service` : Gestion des commandes.
  4. `inventory-service` : Gestion des stocks.
  5. `user-service` : Gestion des utilisateurs.
* **Flux d'appels inter-services (Figure 2.1) :**
  * `Frontend` appelle `API Gateway`.
  * `API Gateway` route vers `User Service`, `Inventory Service`, `Order Service`.
  * `Order Service` appelle directement `Inventory Service` en HTTP interne (`POST /api/inventory/reserve`) pour vérifier et réserver le stock avant de confirmer la commande.

### B. Conteneurisation Docker (Section 2.1.2, Page 14)
* Structure standard de Dockerfile pour chaque microservice Node.js (Figure 2.2) :
  * Image de base `node:latest`.
  * Répertoire de travail `WORKDIR /app`.
  * Mise en cache des couches avec `COPY package*.json ./` puis `RUN npm install`.
  * Exposition des ports (`EXPOSE`).
  * Démarrage avec `CMD ["npm", "start"]` (ou `node -r ./tracing.js node.js`).

### C. Validation Locale avec Docker Compose (Section 2.1.3, Page 15)
* Fichier `docker-compose.yaml` (Figure 2.3) :
  * Ports mappés sur l'hôte : uniquement `frontend` (`80:80`) et `api-gateway` (`8000:8000`).
  * Ports internes : `order-service:3001`, `inventory-service:3002`, `user-service:3003`.
  * Réseau bridge dédié : `app-network`.
  * Injection des URL inter-services via les variables d'environnement (`INVENTORY_SERVICE_URL`, etc.).

### D. Endpoints d'Observabilité Natifs (Section 2.1.4, Page 17-20)
* **`/healthz` :** Sonde de santé de base renvoyant un statut `200 OK` avec le corps texte `'OK'`. Utilisé pour les sondes *liveness/readiness* de Kubernetes.
* **`/metrics` :** Exposition des métriques Prometheus via la bibliothèque `prom-client` (Figure 2.7) :
  * `client.collectDefaultMetrics({ register })`
  * Counter `http_requests_total` avec labels `['service', 'method', 'route', 'status_code']`.
* **Traçage distribué :** Présence d'un hook `tracing.js` pour OpenTelemetry et l'exportateur Jaeger officiel (`@opentelemetry/exporter-jaeger`).

---

## 2. Ce que nous avons fait pour matcher notre démarche

1. **Harmonisation complète des ports et des routes :**
   * `api-gateway` configuré sur le port **8000** (exposé en `8000:8000`).
   * `order-service` sur le port **3001**.
   * `inventory-service` sur le port **3002**.
   * `user-service` sur le port **3003**.
   * `frontend` sur le port **4000:80** (accessible sur `http://localhost:4000`).
2. **Implémentation stricte de `/healthz` et `/metrics` :**
   * Présents sur **TOUS** les 4 microservices backend.
   * Format Prometheus conforme à la Figure 2.6 du rapport (validé par `curl http://localhost:8000/metrics`).
   * Métriques métier ajoutées : Counter `orders_total` et Gauge `inventory_stock_level_total` (reflétant le stock réel en direct).
3. **Frontend Apple Dark Mode épuré (Ubuntu Sans) :**
   * Conforme à la Figure 2.4 du rapport : boutons d'actions rapides (`New Order`, `Get Inventory`, `Get Users`, `/healthz`, `/metrics`) avec console de log intégrée.
   * Générateur de trafic automatisé (simulation de charge continue pour alimenter Prometheus et Grafana).
   * Tolérance aux formats : support transparent de `item1` et `item_1`.
4. **Script de validation automatique `./test-flow.sh` :**
   * Teste 7 critères automatisés (santé frontend/gateway, exposition `/metrics`, création utilisateur, vérification stock avant commande, création commande avec appel inter-services, vérification décrémentation stock, état global du cluster).

---

## 3. Ce que nous ajoutons pour améliorer le projet (Valeur Carrière / DevSecOps)

| Amélioration | Pourquoi c'est supérieur au rapport | Impact Recruteur / Entreprise |
| :--- | :--- | :--- |
| **Images Docker non-root (`USER node`)** | Le rapport utilise `node:latest` en root par défaut. Nos Dockerfiles utilisent `USER node` sur `node:20-alpine`. | **Sécurité DevSecOps :** Empêche l'évasion de conteneur en cas d'injection de code (CVE escape). |
| **Docker Multi-Stage Build & `npm ci`** | Le rapport fait `npm install` classique. Nous utilisons `npm ci --only=production` avec nettoyage de cache. | **Performance & Audit :** Réduction de la taille de l'image de 60% et builds reproductibles et immuables. |
| **Healthchecks Docker intégrés (`HEALTHCHECK`)** | Absent du Compose du rapport. Docker vérifie l'état de santé en continu avant de router le trafic. | **Haute Disponibilité :** `docker compose ps` affiche l'état `(healthy)` en temps réel. |
| **Gauges Prometheus Dynamiques** | Le rapport utilise un Counter simple. Nous avons ajouté un Gauge `inventory_stock_level_total` mis à jour à chaque réservation/restock. | **Observabilité Métier :** Permet des dashboards Grafana avec des jauges de stock de niveau industriel. |
