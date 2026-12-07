# 07 — Architecture Azure sécurisée

## Périmètre du lab

L’environnement `dev` utilise Azure pour le réseau, les machines Jenkins, Kubernetes, les images, les secrets, l’état de la plateforme Terraform et l’observabilité. GitHub reste le gestionnaire de code du projet. Un second dépôt Git privé contient l’état désiré d’AKS. Si l’exigence inclut aussi l’hébergement de Git sur Azure, prévoir Azure Repos pour ces deux dépôts et adapter les identités Git. Jenkins conserve la CI et Argo CD conserve la CD.

Le premier déploiement utilise un seul VNet. L’API AKS, ACR, Key Vault, Blob Storage et les machines virtuelles sont accessibles sur IP privée. La démonstration passe par Bastion puis un port-forward. Bastion Standard porte l’entrée administrative publique et NAT Gateway porte l’IP de sortie. Les commandes, le stock et les utilisateurs utilisent des données de test en mémoire, avec une réplique applicative par composant pour garder les résultats cohérents pendant la démo.

```mermaid
flowchart LR
    OP["Poste opérateur"] --> BAS["Azure Bastion"]
    CODE["GitHub · code source"] --> JC
    JC -->|"Branche et PR revues"| GIT["GitHub · état désiré"]
    subgraph AZ["Azure · environnement dev"]
        BAS --> OPS["VM d’administration privée"]
        OPS -->|"Terraform via Private Link"| ST["Blob Storage · state dev"]
        OPS -->|"HTTPS · API privée"| AKS
        OPS -->|"Tunnel d’administration"| JC["VM contrôleur Jenkins"]
        JC -->|"SSH"| JA["VM agent Jenkins"]
        JA -->|"Push par identité managée"| ACR["ACR Premium · Private Link"]
        subgraph AKS["AKS privé"]
            ARGO["Argo CD"]
            APP["Nginx → Gateway → utilisateurs / commandes / stock"]
            ARGO -->|"Réconcilie"| APP
        end
        GIT -->|"Lu par Argo CD"| ARGO
        AKS -->|"Pull par identité kubelet"| ACR
        JC --> KV["Key Vault · Private Link"]
        APP --> MON["Azure Monitor · Prometheus, Logs, Application Insights"]
    end
```

Les flèches depuis Git représentent le flux de données. Jenkins interroge GitHub via HTTPS et Argo CD lit le dépôt depuis AKS. Le MVP ne nécessite aucun webhook entrant. [Architecture de référence AKS](https://learn.microsoft.com/en-us/azure/architecture/reference-architectures/containers/aks/baseline-aks)

## Réseau et flux

Proposition d’adressage à valider avec les réseaux existants avant de créer AKS.

| Réseau | Exemple | Usage |
| --- | --- | --- |
| VNet | `10.42.0.0/16` | VNet dédié au lab |
| `AzureBastionSubnet` | `10.42.0.0/26` | Azure Bastion Standard avec client natif activé |
| Administration | `10.42.1.0/27` | VM pour Terraform, Azure CLI, Helm et kubectl |
| Jenkins contrôleur | `10.42.1.32/27` | Contrôleur Jenkins, disque persistant |
| Jenkins agent | `10.42.1.64/27` | Agent de build et de publication |
| Nœuds AKS | `10.42.4.0/23` | Nœuds Linux, Azure CNI Overlay avec Cilium |
| Private Endpoints | `10.42.8.0/27` | ACR, Key Vault et Blob |
| Pods / Services AKS | `10.244.0.0/16` / `10.240.0.0/16` | CIDR hors VNet, DNS service `10.240.0.10` |

- Bastion autorise l’accès SSH à la VM d’administration. Les NSG autorisent ensuite l’administration SSH vers Jenkins depuis la VM d’administration et le lancement SSH de l’agent depuis le contrôleur. Les autres flux latéraux initiés entre ces sous-réseaux sont bloqués, sauf besoins documentés.
- Utiliser `userAssignedNATGateway` pour AKS dans le VNet existant et une sortie NAT sur les sous-réseaux VM qui en ont besoin. Autoriser les sorties nécessaires à AKS, Entra, GitHub, npm, aux images de base et aux bases de vulnérabilités. NAT fournit la sortie Internet et une adresse de sortie stable. Pour filtrer par FQDN et inspecter le trafic, planifier Azure Firewall avec UDR et repasser la recette réseau.
- Lier les zones DNS Private Link Blob, ACR et Key Vault au VNet. Utiliser la zone privée gérée par AKS pour l’API et désactiver le FQDN public. Les Private Endpoints sont utilisés depuis l’agent ou la VM d’administration, selon les accès attribués. Pour le registre, vérifier le DNS du serveur de connexion et celui du serveur régional de données.
- Dans `app`, utiliser des `ClusterIP` et limiter les flux entre pods avec NetworkPolicy. Le port-forward d’administration passe par l’API AKS et nécessite un accès Kubernetes spécifique. Les backends actuels ont des routes d’écriture sans authentification. Toute démo publique nécessite d’abord une politique d’accès à l’application et une revue des routes exposées, suivies d’une entrée HTTPS protégée par WAF devant le seul frontend.

[NAT Gateway avec AKS](https://learn.microsoft.com/en-us/azure/aks/nat-gateway) · [Bastion et client natif](https://learn.microsoft.com/en-us/azure/bastion/native-client) · [Private Link pour ACR](https://learn.microsoft.com/en-us/azure/container-registry/container-registry-private-link)

## Identités et responsabilités

| Identité | Accès nécessaire |
| --- | --- |
| Opérateur Terraform | Rôles Azure au périmètre des groupes du lab et droits de délégation séparés pour les attributions de rôles. `Storage Blob Data Contributor` sur le conteneur de state `dev` |
| Groupe Entra d’administration AKS | Récupération du contexte utilisateur et Azure RBAC pour Kubernetes. Droits de bootstrap temporaires limités aux membres désignés |
| Identité du plan de contrôle AKS | Droits réseau ciblés sur le sous-réseau AKS et rôle `Managed Identity Operator` sur l’identité kubelet prédéfinie |
| Identité kubelet AKS | `AcrPull` sur l’ACR en mode RBAC Registry Permissions |
| Identité de la VM agent Jenkins | `AcrPush` sur l’ACR du lab, sans rôle AKS ni accès au state |
| Identité de la VM contrôleur Jenkins | Lecture des secrets Jenkins explicitement attribués dans Key Vault. Le jeton de promotion Git est généré séparément et limité au dépôt GitOps |
| Argo CD | Lecture du seul dépôt GitOps, contrôle des ressources Kubernetes selon l’AppProject et le RBAC |
| Backends instrumentés | Workload Identity par service instrumenté et droit d’ingestion Application Insights sur la ressource du lab |

En mode ACR RBAC + ABAC, utiliser les rôles Repository Reader et Writer avec des conditions adaptées, et attribuer la lecture au kubelet explicitement. Le MVP choisit le mode RBAC classique avec un registre dédié à ce lab. [Intégration AKS et ACR](https://learn.microsoft.com/en-us/azure/aks/cluster-container-registry-integration) · [Workload Identity AKS](https://learn.microsoft.com/en-us/azure/aks/workload-identity-overview)

## Arbitrer avant de provisionner

- Confirme abonnement, tenant et région. Vérifie la disponibilité d’AKS, des SKU de VM, d’ACR Premium, de Bastion, des composants Azure Monitor et les quotas vCPU. Dimensionne les pools AKS pour l’application, Argo CD et les agents Azure Monitor.
- Calcule le coût de la région et de la durée du lab. Les postes structurants sont les nœuds, les VM Jenkins et d’administration, les disques, ACR Premium, Bastion, NAT, les Private Endpoints et la télémétrie. Azure Managed Grafana reste optionnel pour la première exécution, avec PromQL et les dashboards Azure Monitor pour démarrer.
- Documente le budget et les horaires du lab. Choisis qui peut administrer Azure, approuver une PR de promotion et consulter les preuves de recette. [Calculateur Azure](https://azure.microsoft.com/en-us/pricing/calculator/) · [Budgets Azure](https://learn.microsoft.com/en-us/azure/cost-management-billing/costs/tutorial-acm-create-budgets)

Suite · [08 — Terraform, réseau, AKS et ACR](08_TERRAFORM_AKS_ACR.md)
