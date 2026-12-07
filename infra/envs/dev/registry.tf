resource "azurerm_container_registry" "lab" {
  name                          = replace(local.prefix, "-", "")
  resource_group_name           = local.resource_group_name
  location                      = local.location
  sku                           = "Premium"
  role_assignment_mode          = "LegacyRegistryPermissions"
  admin_enabled                 = false
  anonymous_pull_enabled        = false
  public_network_access_enabled = false
  network_rule_bypass_option    = "None"
  data_endpoint_enabled         = true
  export_policy_enabled         = false
  tags                          = local.tags
}

module "acr_endpoint" {
  source = "../../modules/private-endpoint"

  name                = "${local.prefix}-acr-pe"
  resource_group_name = local.resource_group_name
  location            = local.location
  subnet_id           = var.bootstrap.endpoint_subnet_id
  virtual_network_id  = var.bootstrap.virtual_network_id
  target_id           = azurerm_container_registry.lab.id
  subresource         = "registry"
  dns_zone            = "privatelink.azurecr.io"
  tags                = local.tags
}

resource "azurerm_role_assignment" "acr_pull" {
  scope                            = azurerm_container_registry.lab.id
  role_definition_name             = "AcrPull"
  principal_id                     = azurerm_user_assigned_identity.aks["kubelet"].principal_id
  principal_type                   = "ServicePrincipal"
  skip_service_principal_aad_check = true
}

resource "azurerm_role_assignment" "acr_agent" {
  for_each = toset(["AcrPush", "Reader"])

  scope                            = azurerm_container_registry.lab.id
  role_definition_name             = each.key
  principal_id                     = module.jenkins["agent"].principal_id
  principal_type                   = "ServicePrincipal"
  skip_service_principal_aad_check = true
}
