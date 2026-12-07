locals {
  repositories = toset(["frontend", "api-gateway", "user-service", "order-service", "inventory-service"])
}

resource "azurerm_container_registry" "lab" {
  name                          = "msappaks${var.suffix}"
  resource_group_name           = azurerm_resource_group.lab.name
  location                      = var.location
  sku                           = "Basic"
  admin_enabled                 = false
  anonymous_pull_enabled        = false
  public_network_access_enabled = true
  tags                          = local.tags
}

resource "azurerm_role_assignment" "acr_pull" {
  scope                            = azurerm_container_registry.lab.id
  role_definition_name             = "AcrPull"
  principal_id                     = azurerm_user_assigned_identity.aks["kubelet"].principal_id
  principal_type                   = "ServicePrincipal"
  skip_service_principal_aad_check = true
}

resource "azurerm_container_registry_scope_map" "jenkins_push" {
  name                    = "jenkins-push"
  resource_group_name     = azurerm_resource_group.lab.name
  container_registry_name = azurerm_container_registry.lab.name
  actions = flatten([
    for repository in local.repositories : [
      for action in ["content/read", "content/write", "metadata/read"] :
      "repositories/${repository}/${action}"
    ]
  ])
}

resource "azurerm_container_registry_token" "jenkins_push" {
  name                    = "jenkins-push"
  resource_group_name     = azurerm_resource_group.lab.name
  container_registry_name = azurerm_container_registry.lab.name
  scope_map_id            = azurerm_container_registry_scope_map.jenkins_push.id
  enabled                 = true
}
