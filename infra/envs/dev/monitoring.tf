resource "azurerm_log_analytics_workspace" "lab" {
  name                         = "${local.prefix}-logs"
  resource_group_name          = local.resource_group_name
  location                     = local.location
  sku                          = "PerGB2018"
  retention_in_days            = 30
  daily_quota_gb               = 0.1
  local_authentication_enabled = false
  tags                         = local.tags
}

resource "azurerm_monitor_workspace" "lab" {
  name                = "${local.prefix}-metrics"
  resource_group_name = local.resource_group_name
  location            = local.location
  tags                = local.tags
}

resource "azurerm_application_insights" "lab" {
  name                         = "${local.prefix}-traces"
  resource_group_name          = local.resource_group_name
  location                     = local.location
  application_type             = "web"
  workspace_id                 = azurerm_log_analytics_workspace.lab.id
  local_authentication_enabled = false
  tags                         = local.tags
}
