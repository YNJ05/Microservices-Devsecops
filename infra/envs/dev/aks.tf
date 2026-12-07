data "azurerm_client_config" "current" {}

resource "azurerm_user_assigned_identity" "aks" {
  for_each = toset(["control", "kubelet"])

  name                = "${local.prefix}-${each.key}"
  resource_group_name = local.resource_group_name
  location            = local.location
  tags                = local.tags
}

resource "azurerm_role_assignment" "aks_network" {
  # AKS with system-managed DNS also needs to create a DNS link to this VNet.
  scope                            = var.bootstrap.virtual_network_id
  role_definition_name             = "Network Contributor"
  principal_id                     = azurerm_user_assigned_identity.aks["control"].principal_id
  principal_type                   = "ServicePrincipal"
  skip_service_principal_aad_check = true
}

resource "azurerm_role_assignment" "aks_kubelet_operator" {
  scope                            = azurerm_user_assigned_identity.aks["kubelet"].id
  role_definition_name             = "Managed Identity Operator"
  principal_id                     = azurerm_user_assigned_identity.aks["control"].principal_id
  principal_type                   = "ServicePrincipal"
  skip_service_principal_aad_check = true
}

resource "azurerm_kubernetes_cluster" "lab" {
  name                                = "${local.prefix}-aks"
  resource_group_name                 = local.resource_group_name
  node_resource_group                 = "${local.prefix}-nodes-rg"
  location                            = local.location
  dns_prefix                          = local.prefix
  sku_tier                            = "Free"
  kubernetes_version                  = var.kubernetes_version
  private_cluster_enabled             = true
  private_cluster_public_fqdn_enabled = false
  private_dns_zone_id                 = "System"
  local_account_disabled              = true
  role_based_access_control_enabled   = true
  run_command_enabled                 = false
  oidc_issuer_enabled                 = true
  workload_identity_enabled           = true
  tags                                = local.tags

  node_provisioning_profile {
    mode = "Manual"
  }

  default_node_pool {
    name                        = "system"
    vm_size                     = "Standard_D4as_v5"
    node_count                  = 2
    vnet_subnet_id              = var.bootstrap.aks_subnet_id
    node_public_ip_enabled      = false
    os_disk_type                = "Managed"
    os_disk_size_gb             = 64
    os_sku                      = "Ubuntu2404"
    temporary_name_for_rotation = "rotation"
    tags                        = local.tags

    upgrade_settings {
      max_surge = "1"
    }
  }

  identity {
    type         = "UserAssigned"
    identity_ids = [azurerm_user_assigned_identity.aks["control"].id]
  }

  kubelet_identity {
    client_id                 = azurerm_user_assigned_identity.aks["kubelet"].client_id
    object_id                 = azurerm_user_assigned_identity.aks["kubelet"].principal_id
    user_assigned_identity_id = azurerm_user_assigned_identity.aks["kubelet"].id
  }

  azure_active_directory_role_based_access_control {
    tenant_id              = data.azurerm_client_config.current.tenant_id
    azure_rbac_enabled     = true
    admin_group_object_ids = [var.aks_admin_group_object_id]
  }

  network_profile {
    network_plugin      = "azure"
    network_plugin_mode = "overlay"
    network_data_plane  = "cilium"
    network_policy      = "cilium"
    outbound_type       = "userAssignedNATGateway"
    pod_cidr            = "10.244.0.0/16"
    service_cidr        = "10.240.0.0/16"
    dns_service_ip      = "10.240.0.10"
  }

  depends_on = [
    azurerm_role_assignment.aks_network,
    azurerm_role_assignment.aks_kubelet_operator,
    azurerm_role_assignment.acr_pull,
    module.acr_endpoint,
  ]
}

resource "azurerm_role_assignment" "aks_credentials" {
  scope                = azurerm_kubernetes_cluster.lab.id
  role_definition_name = "Azure Kubernetes Service Cluster User Role"
  principal_id         = var.aks_admin_group_object_id
  principal_type       = "Group"
}
