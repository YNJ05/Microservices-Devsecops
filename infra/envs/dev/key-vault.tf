resource "azurerm_key_vault" "lab" {
  name                          = "kv-${local.prefix}"
  resource_group_name           = local.resource_group_name
  location                      = local.location
  tenant_id                     = data.azurerm_client_config.current.tenant_id
  sku_name                      = "standard"
  rbac_authorization_enabled    = true
  public_network_access_enabled = false
  purge_protection_enabled      = true
  soft_delete_retention_days    = 7
  tags                          = local.tags

  network_acls {
    bypass         = "None"
    default_action = "Deny"
  }
}

module "vault_endpoint" {
  source = "../../modules/private-endpoint"

  name                = "${local.prefix}-vault-pe"
  resource_group_name = local.resource_group_name
  location            = local.location
  subnet_id           = var.bootstrap.endpoint_subnet_id
  virtual_network_id  = var.bootstrap.virtual_network_id
  target_id           = azurerm_key_vault.lab.id
  subresource         = "vault"
  dns_zone            = "privatelink.vaultcore.azure.net"
  tags                = local.tags
}

resource "azurerm_role_assignment" "vault_operator" {
  scope                = azurerm_key_vault.lab.id
  role_definition_name = "Key Vault Secrets Officer"
  principal_id         = var.bootstrap.operator_object_id
  principal_type       = "User"
}
