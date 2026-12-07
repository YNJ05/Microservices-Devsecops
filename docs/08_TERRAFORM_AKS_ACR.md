# 08 — Bootstrap Terraform, réseau, AKS et ACR

Les chemins `infra/…` et les outputs ci-dessous définissent les fichiers Terraform à créer à cette étape. Le dépôt contient actuellement le guide et les manifests locaux.

## 1. Préparer l’abonnement

Avec Azure CLI, Terraform et les droits requis, sélectionne explicitement le bon abonnement. Renseigne les variables du lab avant d’utiliser les commandes.

```bash
az login
az account set --subscription "$AZ_SUBSCRIPTION_ID"
az account show --query '{subscription:id,tenant:tenantId}' -o table
az aks get-versions --location "$AZ_LOCATION" -o table
az vm list-usage --location "$AZ_LOCATION" -o table
```

Vérifie que les fournisseurs Azure nécessaires sont enregistrés pour les ressources choisies. Prépare les groupes Entra opérateurs, la clé **publique** SSH de la VM d’administration, le nom unique du compte Storage et d’ACR, les adresses hors conflit et les tags `project`, `environment`, `owner`. Prévois un groupe de ressources bootstrap et un groupe de ressources plateforme. Épingle Terraform, AzureRM et les images VM maintenues. Versionne `.terraform.lock.hcl` pour chaque root.

## 2. Créer `infra/bootstrap/`

| Ressource | Configuration |
| --- | --- |
| Groupes de ressources | Créer les groupes du lab ou réutiliser des groupes approuvés et documentés |
| Réseau | VNet, sous-réseaux, NSG, NAT Gateway et associations décrites dans l’étape 07 |
| Administration | Bastion Standard avec tunneling activé et VM Linux sans IP publique, SSH par clé publique depuis Bastion |
| State | StorageV2, accès public réseau et public aux blobs désactivés, HTTPS, Shared Key désactivé, conteneur privé `tfstate-dev`, versioning et soft delete |
| DNS et IAM | Private Endpoint Blob lié à `privatelink.blob.core.windows.net`, zone liée au VNet, droit Blob attribué à l’opérateur au périmètre du conteneur |
| Coûts | Budget et contacts confirmés. Vérifier l’arrivée des notifications |

Ce premier root utilise un state local sur poste chiffré, avec sauvegarde chiffrée. Les ressources, y compris le conteneur du backend, sont créées via Azure Resource Manager. Pour `azurerm_storage_container`, utilise l’identifiant du compte `storage_account_id` sur une version AzureRM compatible. La VM d’administration fournit ensuite l’accès privé au backend `dev`. [Conteneur Storage dans AzureRM](https://registry.terraform.io/providers/hashicorp/azurerm/latest/docs/resources/storage_container)

```bash
terraform -chdir=infra/bootstrap fmt -check -recursive
terraform -chdir=infra/bootstrap init
terraform -chdir=infra/bootstrap validate
terraform -chdir=infra/bootstrap plan -out=bootstrap.tfplan
terraform -chdir=infra/bootstrap show bootstrap.tfplan
# Après revue du plan et du budget
terraform -chdir=infra/bootstrap apply bootstrap.tfplan
```

Prévois les outputs `bastion_name`, `bootstrap_resource_group`, `ops_vm_id`, `state_storage_account`, `platform_resource_group` et les IDs des sous-réseaux utiles. Transmets ces IDs comme variables de plateforme. Garde les fichiers state, plans, tfvars locaux et `.terraform/` hors Git. Les outputs partagés ne doivent contenir aucun secret.

Ouvre le tunnel depuis le poste local. `BASTION_NAME`, `RG_BOOTSTRAP`, `OPS_VM_ID` et `OPS_USER` désignent les valeurs du bootstrap.

```bash
az network bastion tunnel --name "$BASTION_NAME" --resource-group "$RG_BOOTSTRAP" \
  --target-resource-id "$OPS_VM_ID" --resource-port 22 --port 50022
```

Garde le tunnel ouvert. Dans un autre terminal, utilise `ssh -p 50022 "$OPS_USER@127.0.0.1"` en vérifiant l’empreinte SSH de la VM. Depuis cette VM, connecte-toi avec le compte Entra opérateur, retrouve l’IP privée Blob et vérifie l’accès via Azure CLI.

```bash
az login --use-device-code
az account set --subscription "$AZ_SUBSCRIPTION_ID"
getent ahostsv4 "$STATE_STORAGE_ACCOUNT.blob.core.windows.net"
az storage blob list --account-name "$STATE_STORAGE_ACCOUNT" \
  --container-name tfstate-dev --auth-mode login -o table
```

Le DNS doit renvoyer l’adresse du Private Endpoint. Attends la propagation RBAC si le DNS fonctionne mais que le rôle vient d’être attribué. [Connexion à une VM par tunnel Bastion](https://learn.microsoft.com/en-us/azure/bastion/connect-vm-native-client-windows) · [Backend AzureRM](https://developer.hashicorp.com/terraform/language/backend/azurerm)

Si la politique Entra bloque le device code, utilise un mode de connexion interactif autorisé par le tenant depuis un poste d’administration qui dispose de la connectivité privée. Vérifie les deux accès, Azure Resource Manager et Blob, avant de lancer Terraform.

## 3. Créer `infra/envs/dev/` et les modules de plateforme

Déclare le backend suivant dans le root `dev`. Utilise le nom du compte Storage comme paramètre d’initialisation. L’opérateur s’authentifie par Azure CLI depuis la VM.

```hcl
terraform {
  backend "azurerm" {
    use_azuread_auth = true
    use_cli         = true
    container_name  = "tfstate-dev"
    key             = "platform.tfstate"
  }
}
```

| Bloc | Ressources et points à relire dans le plan |
| --- | --- |
| Identités AKS | Créer les identités de contrôle et kubelet. Assigner au plan de contrôle les droits sur son réseau et la gestion de l’identité kubelet avant de créer le cluster |
| ACR | Premium en mode RBAC classique, administrateur désactivé, réseau public désactivé, Private Endpoint et zone `privatelink.azurecr.io`. Attribuer `AcrPull` au kubelet et `AcrPush` à l’agent Jenkins |
| AKS | API privée, aucun FQDN public, comptes locaux désactivés, Entra et Azure RBAC, Azure CNI Overlay avec Cilium, OIDC et Workload Identity, sortie `userAssignedNATGateway`, pools Linux dont un pool système |
| Key Vault | RBAC, purge protection, accès public désactivé, zone `privatelink.vaultcore.azure.net` et identités ciblées. Injecter les secrets après déploiement avec un accès data plane approprié pour éviter leur présence dans le state |
| CI | VM contrôleur et VM agent privées avec disques chiffrés, mises à jour, accès SSH limités et identités distinctes. Garder l’administration de Kubernetes sur la VM dédiée |
| Télémétrie | Log Analytics, Azure Monitor Workspace, Application Insights lié à Log Analytics, paramètres de diagnostic choisis et rétention. Activer les add-ons et créer les accès d’ingestion prévus dans le guide 11 |

Sépare les autorisations d’administration Azure des droits Kubernetes. L’identité kubelet, les droits réseau et les associations NAT doivent exister avant la création du cluster. L’accès Key Vault se divise entre le gestionnaire des secrets et l’identité qui les lit. Les valeurs de secrets sont insérées hors Terraform. [AKS privé](https://learn.microsoft.com/en-us/azure/aks/private-clusters) · [Identités managées AKS](https://learn.microsoft.com/en-us/azure/aks/use-managed-identity)

Depuis la VM d’administration, avec le code Terraform du lab et le contexte Azure du bon abonnement.

```bash
terraform -chdir=infra/envs/dev init -backend-config="storage_account_name=$STATE_STORAGE_ACCOUNT"
terraform -chdir=infra/envs/dev fmt -check -recursive
terraform -chdir=infra/envs/dev validate
terraform -chdir=infra/envs/dev plan -out=dev.tfplan
terraform -chdir=infra/envs/dev show dev.tfplan
# Après revue du plan
terraform -chdir=infra/envs/dev apply dev.tfplan
```

## 4. Vérifier avant d’installer Jenkins et Argo CD

Utilise les outputs de plateforme pour renseigner `RG_PLATFORM`, `AKS_NAME`, `ACR_NAME` et les noms/FQDN issus des ressources. Installe `kubectl`, `kubelogin` et Helm sur la VM d’administration. Le contexte obtenu utilise Entra. Après l’accès au contexte, vérifie aussi la connectivité depuis AKS vers le registre.

```bash
az aks get-credentials --resource-group "$RG_PLATFORM" --name "$AKS_NAME"
kubelogin convert-kubeconfig -l azurecli
kubectl get nodes -o wide
kubectl auth can-i create namespaces
az aks check-acr --resource-group "$RG_PLATFORM" --name "$AKS_NAME" --acr "$ACR_NAME"
```

- Le FQDN AKS privé se résout depuis la VM d’administration. Les nœuds et les VM de build et d’administration n’ont pas d’IP publique. Les ports d’administration autorisés partent des sous-réseaux prévus.
- Depuis l’agent, le login serveur ACR et son endpoint de données se résolvent en privé. Depuis le contrôleur, Key Vault se résout en privé. Confirme aussi que le réseau public des trois ressources PaaS est désactivé.
- Le state `platform.tfstate` est dans le conteneur privé. Un nouveau plan avec les mêmes entrées ne propose aucun changement inattendu. Conserve le détail du plan et du périmètre des rôles dans les preuves.
- Pour arrêter ou supprimer le lab, suivre [l’ordre de retrait](12_RECETTE_CYCLE_DE_VIE_AZURE.md#arrêter-ou-retirer-le-lab), qui conserve le backend jusqu’à la fin de la destruction.

Suite · [09 — Jenkins sur Azure et publication dans ACR](09_JENKINS_ACR.md)
