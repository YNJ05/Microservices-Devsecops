output "bootstrap_resource_group" {
  value = azurerm_resource_group.bootstrap.name
}

output "platform_resource_group" {
  value = azurerm_resource_group.platform.name
}

output "bastion_name" {
  value = azurerm_bastion_host.lab.name
}

output "ops_vm_id" {
  value = module.ops.id
}

output "ops_username" {
  value = var.admin_username
}

output "state_storage_account" {
  value = azurerm_storage_account.state.name
}

output "subscription_id" {
  value = var.subscription_id
}

output "platform_inputs" {
  description = "Pass these inputs to the platform root as bootstrap.auto.tfvars.json."
  value = {
    bootstrap = {
      subscription_id      = var.subscription_id
      location             = var.location
      prefix               = local.prefix
      resource_group_name  = azurerm_resource_group.platform.name
      virtual_network_id   = azurerm_virtual_network.lab.id
      aks_subnet_id        = azurerm_subnet.lab["aks"].id
      endpoint_subnet_id   = azurerm_subnet.lab["private-endpoints"].id
      controller_subnet_id = azurerm_subnet.lab["jenkins-controller"].id
      agent_subnet_id      = azurerm_subnet.lab["jenkins-agent"].id
      admin_username       = var.admin_username
      ssh_public_key       = trimspace(file(pathexpand(var.ssh_public_key_path)))
      ubuntu_image_version = var.ubuntu_image_version
      operator_object_id   = var.operator_object_id
      tags                 = local.tags
    }
  }
}
