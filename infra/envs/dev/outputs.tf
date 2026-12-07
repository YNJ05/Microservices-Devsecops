output "platform_resource_group" { value = local.resource_group_name }
output "aks_name" { value = azurerm_kubernetes_cluster.lab.name }
output "aks_private_fqdn" { value = azurerm_kubernetes_cluster.lab.private_fqdn }
output "aks_oidc_issuer_url" { value = azurerm_kubernetes_cluster.lab.oidc_issuer_url }
output "acr_name" { value = azurerm_container_registry.lab.name }
output "acr_login_server" { value = azurerm_container_registry.lab.login_server }
output "key_vault_name" { value = azurerm_key_vault.lab.name }
output "key_vault_id" { value = azurerm_key_vault.lab.id }

output "jenkins_private_ips" {
  value = { for name, vm in module.jenkins : name => vm.private_ip }
}

output "jenkins_controller_principal_id" {
  value = module.jenkins["controller"].principal_id
}

output "log_analytics_workspace_id" { value = azurerm_log_analytics_workspace.lab.id }
output "monitor_workspace_id" { value = azurerm_monitor_workspace.lab.id }
output "application_insights_id" { value = azurerm_application_insights.lab.id }
