output "resource_group_name" { value = azurerm_resource_group.lab.name }
output "vm_name" { value = azurerm_linux_virtual_machine.k3s.name }
output "ssh_target" { value = "${local.admin_username}@${azurerm_public_ip.k3s.ip_address}" }
output "acr_name" { value = azurerm_container_registry.lab.name }
output "acr_login_server" { value = azurerm_container_registry.lab.login_server }
