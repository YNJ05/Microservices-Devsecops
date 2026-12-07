output "resource_group_name" { value = azurerm_resource_group.lab.name }
output "aks_name" { value = azurerm_kubernetes_cluster.lab.name }
output "aks_fqdn" { value = azurerm_kubernetes_cluster.lab.fqdn }
output "acr_name" { value = azurerm_container_registry.lab.name }
output "acr_login_server" { value = azurerm_container_registry.lab.login_server }
output "oidc_issuer_url" { value = azurerm_kubernetes_cluster.lab.oidc_issuer_url }
output "kubelet_identity_client_id" { value = azurerm_user_assigned_identity.aks["kubelet"].client_id }
