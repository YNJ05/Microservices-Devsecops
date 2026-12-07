output "resource_group_name" { value = azurerm_resource_group.lab.name }
output "aks_name" { value = azurerm_kubernetes_cluster.lab.name }
output "aks_fqdn" { value = azurerm_kubernetes_cluster.lab.fqdn }
output "acr_name" { value = azurerm_container_registry.lab.name }
output "acr_login_server" { value = azurerm_container_registry.lab.login_server }
output "oidc_issuer_url" { value = azurerm_kubernetes_cluster.lab.oidc_issuer_url }
output "kubelet_identity_client_id" { value = azurerm_user_assigned_identity.aks["kubelet"].client_id }
output "log_analytics_workspace_id" { value = azurerm_log_analytics_workspace.lab.id }
output "monitor_workspace_id" { value = azurerm_monitor_workspace.lab.id }
output "application_insights_id" { value = azurerm_application_insights.lab.id }
output "application_insights_connection_string" {
  value     = azurerm_application_insights.lab.connection_string
  sensitive = true
}
output "telemetry_identity_client_ids" {
  value = { for k, v in azurerm_user_assigned_identity.telemetry : k => v.client_id }
}
