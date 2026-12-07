resource "azurerm_storage_account" "state" {
  name                            = "stmsappdev${var.suffix}"
  resource_group_name             = azurerm_resource_group.bootstrap.name
  location                        = var.location
  account_kind                    = "StorageV2"
  account_tier                    = "Standard"
  account_replication_type        = "LRS"
  min_tls_version                 = "TLS1_2"
  https_traffic_only_enabled      = true
  public_network_access           = "Disabled"
  shared_access_key_enabled       = false
  allow_nested_items_to_be_public = false
  default_to_oauth_authentication = true
  tags                            = local.tags

  blob_properties {
    versioning_enabled = true

    delete_retention_policy {
      days = 7
    }

    container_delete_retention_policy {
      days = 7
    }
  }
}

resource "azurerm_storage_container" "state" {
  name                  = "tfstate-dev"
  storage_account_id    = azurerm_storage_account.state.id
  container_access_type = "private"
}

module "blob_endpoint" {
  source = "../modules/private-endpoint"

  name                = "${local.prefix}-blob-pe"
  resource_group_name = azurerm_resource_group.bootstrap.name
  location            = var.location
  subnet_id           = azurerm_subnet.lab["private-endpoints"].id
  virtual_network_id  = azurerm_virtual_network.lab.id
  target_id           = azurerm_storage_account.state.id
  subresource         = "blob"
  dns_zone            = "privatelink.blob.core.windows.net"
  tags                = local.tags
}

resource "azurerm_role_assignment" "state_operator" {
  scope                = azurerm_storage_container.state.id
  role_definition_name = "Storage Blob Data Contributor"
  principal_id         = var.operator_object_id
  principal_type       = "User"
}
