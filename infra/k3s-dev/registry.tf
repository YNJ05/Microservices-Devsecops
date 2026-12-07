locals {
  repositories = toset(["frontend", "api-gateway", "user-service", "order-service", "inventory-service"])
  registry_permissions = {
    k3s-pull     = ["content/read"]
    jenkins-push = ["content/read", "content/write", "metadata/read"]
  }
}

resource "azurerm_container_registry" "lab" {
  name                          = "msappk3s${var.suffix}"
  resource_group_name           = azurerm_resource_group.lab.name
  location                      = var.location
  sku                           = "Basic"
  admin_enabled                 = false
  public_network_access_enabled = true
  tags                          = local.tags
}

resource "azurerm_container_registry_scope_map" "lab" {
  for_each = local.registry_permissions

  name                    = each.key
  resource_group_name     = azurerm_resource_group.lab.name
  container_registry_name = azurerm_container_registry.lab.name
  actions = flatten([
    for repository in local.repositories : [
      for action in each.value : "repositories/${repository}/${action}"
    ]
  ])
}

resource "azurerm_container_registry_token" "lab" {
  for_each = local.registry_permissions

  name                    = each.key
  resource_group_name     = azurerm_resource_group.lab.name
  container_registry_name = azurerm_container_registry.lab.name
  scope_map_id            = azurerm_container_registry_scope_map.lab[each.key].id
  enabled                 = true
}
