module "jenkins" {
  source = "../../modules/private-linux-vm"
  for_each = {
    controller = { size = "Standard_D2as_v5", subnet_id = var.bootstrap.controller_subnet_id }
    agent      = { size = "Standard_D4as_v5", subnet_id = var.bootstrap.agent_subnet_id }
  }

  name                 = "${local.prefix}-jenkins-${each.key}"
  resource_group_name  = local.resource_group_name
  location             = local.location
  subnet_id            = each.value.subnet_id
  size                 = each.value.size
  admin_username       = var.bootstrap.admin_username
  ssh_public_key       = var.bootstrap.ssh_public_key
  ubuntu_image_version = var.bootstrap.ubuntu_image_version
  managed_identity     = true
  tags                 = local.tags
}

resource "azurerm_managed_disk" "jenkins_home" {
  name                 = "${local.prefix}-jenkins-home"
  resource_group_name  = local.resource_group_name
  location             = local.location
  storage_account_type = "StandardSSD_LRS"
  create_option        = "Empty"
  disk_size_gb         = 64
  tags                 = local.tags
}

resource "azurerm_virtual_machine_data_disk_attachment" "jenkins_home" {
  managed_disk_id    = azurerm_managed_disk.jenkins_home.id
  virtual_machine_id = module.jenkins["controller"].id
  lun                = 0
  caching            = "None"
}
