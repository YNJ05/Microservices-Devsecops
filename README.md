# 🛡️ DevSecOps Microservices Architecture (Node.js)

A lightweight, secure, and production-ready microservices architecture built with **Node.js (Express)**, specifically engineered for **DevSecOps** pipelines, vulnerability scanning (Trivy, Snyk), and container security best practices.

---

## 🏗️ Architecture Overview

The application is composed of **5 decoupled microservices** with independent `Dockerfile`s that communicate over a private Docker network:

```
                  ┌────────────────────────────────────────┐
                  │      Nginx Frontend UI (Port 4000)     │
                  │       (Traffic Generator & Tester)     │
                  └───────────────────┬────────────────────┘
                                      │ HTTP
                                      ▼
                  ┌────────────────────────────────────────┐
                  │       Express API Gateway (Port 5000)  │
                  └───────┬──────────────┬──────────────┬──┘
                          │ HTTP         │ HTTP         │ HTTP
                          ▼              ▼              ▼
                 ┌───────────────┐ ┌─────────────┐ ┌───────────────────┐
                 │  UserService  │ │OrderService │ │  InventoryService │
                 │  (Port 5001)  │ │ (Port 5002) │ │    (Port 5003)    │
                 └───────────────┘ └──────┬──────┘ └─────────▲─────────┘
                                          │       HTTP       │
                                          └──────────────────┘
                                        (Reserve/Check Stock)
```

### Services & Responsibilities:
1. **Frontend (`Nginx :4000`)**: Interface utilisateur servie par Nginx permettant de tester les services et de générer du trafic en continu.
2. **API Gateway (`Express.js :5000`)**: Point d'entrée unique qui reçoit les requêtes du frontend et les route vers les services internes appropriés (`/api/users`, `/api/orders`, `/api/inventory`).
3. **User Service (`:5001`)**: Gère les informations des utilisateurs (création, consultation, suppression).
4. **Order Service (`:5002`)**: Gère la création de commandes. Communique directement par HTTP avec l'**Inventory Service** pour vérifier et réserver les stocks.
5. **Inventory Service (`:5003`)**: Gère l'état des stocks des articles (consultation, réservation, réapprovisionnement).

---

## 🔒 DevSecOps Best Practices Implemented

| Security Pillar | Implementation Detail |
|---|---|
| **Base Image Hardening** | Uses minimal `node:20-alpine` images (smaller attack surface, faster scanning, drastically fewer CVEs). |
| **Least Privilege (Non-Root)** | All containers execute as `USER node` instead of default `root`. |
| **Secrets Protection** | Dedicated `.dockerignore` files prevent `.env`, git history, or local build artifacts from leaking into images. |
| **Deterministic Builds** | `npm ci --only=production --ignore-scripts` ensures reproducible builds and prevents arbitrary build-script execution attacks. |
| **HTTP Security Headers** | Built-in `helmet()` middleware configures CSP, HSTS, X-Content-Type-Options, Frameguard, and XSS filters. |
| **DoS Mitigation** | Request payload sizes are limited to `10kb` via `express.json({ limit: '10kb' })`. |
| **Password & Token Security** | Password hashing with `bcryptjs` and cryptographic `jsonwebtoken` verification with expiration. |
| **Container Health Monitoring**| Native `HEALTHCHECK` definitions in each Dockerfile and Docker Compose using `wget --spider`. |
| **Resource Isolation** | Docker Compose limits CPU (`0.50`) and Memory (`256MB`) to defend against resource exhaustion / runaway container attacks. |
| **Zero Vulnerabilities** | Verified with `npm audit` — clean dependencies with zero critical/high/medium vulnerabilities. |

---

## 📁 Repository Structure

```
.
├── auth-service/
│   ├── src/
│   │   └── index.js           # Auth server (JWT, bcrypt, registration, verification)
│   ├── Dockerfile             # Hardened Alpine Dockerfile
│   ├── .dockerignore          # Docker ignore list
│   ├── .env.example           # Environment variables template
│   └── package.json
│
├── frontend/
│   ├── public/
│   │   ├── index.html         # Simple Frontend API Tester Web UI
│   │   ├── style.css          # Modern dark-mode cyber design system
│   │   └── app.js             # Interactive client & 1-click E2E runner
│   ├── src/
│   │   └── index.js           # Lightweight static server & proxy
│   ├── Dockerfile             # Hardened Alpine Dockerfile
│   ├── .dockerignore
│   ├── .env.example
│   └── package.json
│
├── notification-service/
│   ├── src/
│   │   └── index.js           # Notification dispatcher & event logger
│   ├── Dockerfile             # Hardened Alpine Dockerfile
│   ├── .dockerignore
│   ├── .env.example
│   └── package.json
│
├── order-service/
│   ├── src/
│   │   └── index.js           # Order management & inter-service coordinator
│   ├── Dockerfile             # Hardened Alpine Dockerfile
│   ├── .dockerignore
│   ├── .env.example
│   └── package.json
│
├── docker-compose.yml         # Multi-container orchestration & networking
├── test-flow.sh               # Automated end-to-end integration test
└── README.md
```

---

## 🚀 Quick Start (Docker Compose)

### 1. Build and Run All Services
```bash
docker compose up -d --build
```

### 2. Verify Container Health
```bash
docker compose ps
```
All containers will display `(healthy)` status.

### 3. Open the Simple Frontend API Tester (Web UI)
Navigate in your browser to:
```
http://localhost:4000
```
Features available in the frontend:
- **1-Click Full E2E Flow**: Automatically registers a user, extracts JWT, validates signature, places order, checks notifications, and retrieves orders.
- **Microservices Health HUD**: Real-time ping latency for ports 4001, 4002, and 4003.
- **Dedicated Service Tabs**: Interactive consoles for Auth, Orders, and Notifications.
- **DevSecOps Defense Playground**: Interactive tests for 10KB DoS payload limits (HTTP 413), token forging rejection (HTTP 401), unauthorized access protection, weak passwords (HTTP 400), duplicate accounts (HTTP 409), and Helmet security headers.
- **Custom REST Client**: Postman-style request builder with preset endpoints and Bearer token injection.

### 4. Run the Automated CLI Test Suite
Test the entire microservices communication flow via terminal:
```bash
./test-flow.sh
```

### 5. Stop Containers
```bash
docker compose down
```

---

## 📡 API Reference & Inter-Service Testing

### 1. Auth Service (`http://localhost:5001`)

- **Health Check**:
  ```bash
  curl http://localhost:5001/health
  ```
- **Register User**:
  ```bash
  curl -X POST http://localhost:5001/api/auth/register \
    -H "Content-Type: application/json" \
    -d '{"username": "alice", "email": "alice@example.com", "password": "Password123!"}'
  ```
- **Login User**:
  ```bash
  curl -X POST http://localhost:5001/api/auth/login \
    -H "Content-Type: application/json" \
    -d '{"email": "alice@example.com", "password": "Password123!"}'
  ```
- **Verify Token**:
  ```bash
  curl -X POST http://localhost:5001/api/auth/verify \
    -H "Authorization: Bearer <YOUR_JWT_TOKEN>"
  ```

---

### 2. Order Service (`http://localhost:5002`)

- **Health Check**:
  ```bash
  curl http://localhost:5002/health
  ```
- **Create Order (Authenticated)**:
  ```bash
  curl -X POST http://localhost:5002/api/orders \
    -H "Content-Type: application/json" \
    -H "Authorization: Bearer <YOUR_JWT_TOKEN>" \
    -d '{
      "items": [
        {"name": "Security Token", "price": 49.99, "quantity": 1},
        {"name": "Hardware Wallet", "price": 89.00, "quantity": 2}
      ]
    }'
  ```
- **List User Orders**:
  ```bash
  curl http://localhost:5002/api/orders \
    -H "Authorization: Bearer <YOUR_JWT_TOKEN>"
  ```

---

### 3. Notification Service (`http://localhost:5003`)

- **Health Check**:
  ```bash
  curl http://localhost:5003/health
  ```
- **List Dispatched Notifications**:
  ```bash
  curl http://localhost:5003/api/notifications
  ```
- **Filter Notifications by Recipient**:
  ```bash
  curl "http://localhost:5003/api/notifications?recipient=alice@example.com"
  ```

---

## 🛡️ DevSecOps Pipeline Integration Suggestions

If you are incorporating this project into a CI/CD pipeline (e.g., GitHub Actions, GitLab CI, Jenkins), here are the recommended automated security stages:

```mermaid
graph LR
    A[Code Push] --> B[SAST & Linting: ESLint / Hadolint]
    B --> C[SCA: npm audit / Snyk]
    C --> D[Docker Build]
    D --> E[Container Scanning: Trivy / Grype]
    E --> F[DAST / Integration: OWASP ZAP / test-flow.sh]
    F --> G[Deploy]
```

1. **Dockerfile Linting (Hadolint)**:
   ```bash
   hadolint auth-service/Dockerfile
   hadolint order-service/Dockerfile
   hadolint notification-service/Dockerfile
   ```
2. **Software Composition Analysis (SCA)**:
   ```bash
   npm audit --prefix auth-service --audit-level=high
   npm audit --prefix order-service --audit-level=high
   npm audit --prefix notification-service --audit-level=high
   ```
3. **Container Image Scanning (Trivy)**:
   ```bash
   trivy image devsecops/auth-service:1.0.0
   trivy image devsecops/order-service:1.0.0
   trivy image devsecops/notification-service:1.0.0
   ```
