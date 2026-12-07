locals {
  telemetry_services = toset(["api-gateway", "order-service", "inventory-service", "user-service"])
}

resource "azurerm_log_analytics_workspace" "lab" {
  name                         = "${local.prefix}-logs"
  resource_group_name          = azurerm_resource_group.lab.name
  location                     = var.location
  sku                          = "PerGB2018"
  retention_in_days            = 30
  daily_quota_gb               = 0.2
  local_authentication_enabled = false
  tags                         = local.tags
}

resource "azurerm_monitor_workspace" "lab" {
  name                = "${local.prefix}-metrics"
  resource_group_name = azurerm_resource_group.lab.name
  location            = var.location
  tags                = local.tags
}

resource "azurerm_application_insights" "lab" {
  name                         = "${local.prefix}-traces"
  resource_group_name          = azurerm_resource_group.lab.name
  location                     = var.location
  application_type             = "web"
  workspace_id                 = azurerm_log_analytics_workspace.lab.id
  local_authentication_enabled = false
  tags                         = local.tags
}

resource "azurerm_monitor_data_collection_endpoint" "prometheus" {
  name                = "${local.prefix}-prom-dce"
  resource_group_name = azurerm_resource_group.lab.name
  location            = var.location
  kind                = "Linux"
  tags                = local.tags
}

resource "azurerm_monitor_data_collection_rule" "prometheus" {
  name                        = "${local.prefix}-prom-dcr"
  resource_group_name         = azurerm_resource_group.lab.name
  location                    = var.location
  kind                        = "Linux"
  data_collection_endpoint_id = azurerm_monitor_data_collection_endpoint.prometheus.id
  tags                        = local.tags

  destinations {
    monitor_account {
      monitor_account_id = azurerm_monitor_workspace.lab.id
      name               = "MonitoringAccount1"
    }
  }

  data_flow {
    streams      = ["Microsoft-PrometheusMetrics"]
    destinations = ["MonitoringAccount1"]
  }

  data_sources {
    prometheus_forwarder {
      streams = ["Microsoft-PrometheusMetrics"]
      name    = "PrometheusDataSource"
    }
  }
}

resource "azurerm_monitor_data_collection_rule_association" "prometheus" {
  name                    = "${local.prefix}-prom-dcra"
  target_resource_id      = azurerm_kubernetes_cluster.lab.id
  data_collection_rule_id = azurerm_monitor_data_collection_rule.prometheus.id
}

resource "azurerm_monitor_data_collection_rule_association" "prometheus_dce" {
  name                        = "configurationAccessEndpoint"
  target_resource_id          = azurerm_kubernetes_cluster.lab.id
  data_collection_endpoint_id = azurerm_monitor_data_collection_endpoint.prometheus.id
}

resource "azurerm_monitor_data_collection_rule" "container_insights" {
  name                = "${local.prefix}-ci-dcr"
  resource_group_name = azurerm_resource_group.lab.name
  location            = var.location
  kind                = "Linux"
  tags                = local.tags

  destinations {
    log_analytics {
      workspace_resource_id = azurerm_log_analytics_workspace.lab.id
      name                  = "ciworkspace"
    }
  }

  data_flow {
    streams      = ["Microsoft-ContainerLogV2"]
    destinations = ["ciworkspace"]
  }

  data_sources {
    extension {
      name           = "ContainerInsightsExtension"
      extension_name = "ContainerInsights"
      streams        = ["Microsoft-ContainerLogV2"]
      extension_json = jsonencode({
        dataCollectionSettings = {
          interval               = "1m"
          namespaceFilteringMode = "Include"
          namespaces             = ["app"]
          enableContainerLogV2   = true
        }
      })
    }
  }
}

resource "azurerm_monitor_data_collection_rule_association" "container_insights" {
  name                    = "${local.prefix}-ci-dcra"
  target_resource_id      = azurerm_kubernetes_cluster.lab.id
  data_collection_rule_id = azurerm_monitor_data_collection_rule.container_insights.id
}

resource "azurerm_user_assigned_identity" "telemetry" {
  for_each = local.telemetry_services

  name                = "${local.prefix}-${each.key}-otel"
  resource_group_name = azurerm_resource_group.lab.name
  location            = var.location
  tags                = local.tags
}

resource "azurerm_federated_identity_credential" "telemetry" {
  for_each = local.telemetry_services

  name                      = "${local.prefix}-${each.key}-fic"
  user_assigned_identity_id = azurerm_user_assigned_identity.telemetry[each.key].id
  audience                  = ["api://AzureADTokenExchange"]
  issuer    = azurerm_kubernetes_cluster.lab.oidc_issuer_url
  subject   = "system:serviceaccount:app:${each.key}"
}

resource "azurerm_role_assignment" "telemetry_appinsights" {
  for_each = local.telemetry_services

  scope                            = azurerm_application_insights.lab.id
  role_definition_name             = "Monitoring Metrics Publisher"
  principal_id                     = azurerm_user_assigned_identity.telemetry[each.key].principal_id
  principal_type                   = "ServicePrincipal"
  skip_service_principal_aad_check = true
}

resource "azurerm_monitor_action_group" "lab" {
  name                = "${local.prefix}-alerts"
  resource_group_name = azurerm_resource_group.lab.name
  short_name          = "msappaks"
  tags                = local.tags

  dynamic "email_receiver" {
    for_each = var.alert_email != "" ? [var.alert_email] : []
    content {
      name                    = "operator"
      email_address           = email_receiver.value
      use_common_alert_schema = true
    }
  }
}

resource "azurerm_monitor_alert_prometheus_rule_group" "lab" {
  name                = "${local.prefix}-prom-rules"
  resource_group_name = azurerm_resource_group.lab.name
  location            = var.location
  cluster_name        = azurerm_kubernetes_cluster.lab.name
  rule_group_enabled  = true
  interval            = "PT1M"
  scopes              = [azurerm_monitor_workspace.lab.id, azurerm_kubernetes_cluster.lab.id]
  tags                = local.tags

  rule {
    alert      = "InventoryServiceDown"
    enabled    = true
    expression = "(up{app=\"inventory-service\"} == 0) or absent(up{app=\"inventory-service\"})"
    for        = "PT2M"
    severity   = 2
    labels = {
      severity = "warning"
      service  = "inventory-service"
    }
    annotations = {
      summary = "inventory-service scrape target is down or missing"
    }
    action {
      action_group_id = azurerm_monitor_action_group.lab.id
    }
  }

  rule {
    alert      = "ApiGatewayHigh5xx"
    enabled    = true
    expression = "sum(rate(http_requests_total{app=\"api-gateway\",status=~\"5..\"}[5m])) / clamp_min(sum(rate(http_requests_total{app=\"api-gateway\"}[5m])), 1) > 0.05 and sum(rate(http_requests_total{app=\"api-gateway\"}[5m])) > 0.05"
    for        = "PT2M"
    severity   = 2
    labels = {
      severity = "warning"
      service  = "api-gateway"
    }
    annotations = {
      summary = "api-gateway 5xx error rate exceeded 5%"
    }
    action {
      action_group_id = azurerm_monitor_action_group.lab.id
    }
  }
}
