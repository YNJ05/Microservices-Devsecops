locals {
  prefix         = "msapp-k3s-${var.suffix}"
  admin_username = "azureops"
  tags = {
    project     = "microservices-application"
    environment = "k3s-dev"
    managed-by  = "terraform"
  }
}

resource "azurerm_resource_group" "lab" {
  name     = "${local.prefix}-rg"
  location = var.location
  tags     = local.tags
}

resource "azurerm_virtual_network" "lab" {
  name                = "${local.prefix}-vnet"
  resource_group_name = azurerm_resource_group.lab.name
  location            = var.location
  address_space       = ["10.42.0.0/16"]
  tags                = local.tags
}

resource "azurerm_subnet" "k3s" {
  name                            = "k3s"
  resource_group_name             = azurerm_resource_group.lab.name
  virtual_network_name            = azurerm_virtual_network.lab.name
  address_prefixes                = ["10.42.4.0/24"]
  default_outbound_access_enabled = false
}

resource "azurerm_network_security_group" "k3s" {
  name                = "${local.prefix}-nsg"
  resource_group_name = azurerm_resource_group.lab.name
  location            = var.location
  tags                = local.tags

  security_rule {
    name                       = "AllowSshFromOperator"
    priority                   = 100
    direction                  = "Inbound"
    access                     = "Allow"
    protocol                   = "Tcp"
    source_port_range          = "*"
    destination_port_range     = "22"
    source_address_prefix      = var.ssh_source_cidr
    destination_address_prefix = "*"
  }

  security_rule {
    name                       = "DenyOtherInbound"
    priority                   = 200
    direction                  = "Inbound"
    access                     = "Deny"
    protocol                   = "*"
    source_port_range          = "*"
    destination_port_range     = "*"
    source_address_prefix      = "*"
    destination_address_prefix = "*"
  }
}

resource "azurerm_subnet_network_security_group_association" "k3s" {
  subnet_id                 = azurerm_subnet.k3s.id
  network_security_group_id = azurerm_network_security_group.k3s.id
}

resource "azurerm_public_ip" "k3s" {
  name                = "${local.prefix}-pip"
  resource_group_name = azurerm_resource_group.lab.name
  location            = var.location
  allocation_method   = "Static"
  sku                 = "Standard"
  tags                = local.tags
}

resource "azurerm_network_interface" "k3s" {
  name                = "${local.prefix}-nic"
  resource_group_name = azurerm_resource_group.lab.name
  location            = var.location
  tags                = local.tags

  ip_configuration {
    name                          = "primary"
    subnet_id                     = azurerm_subnet.k3s.id
    private_ip_address_allocation = "Dynamic"
    public_ip_address_id          = azurerm_public_ip.k3s.id
  }
}

resource "azurerm_linux_virtual_machine" "k3s" {
  name                            = "${local.prefix}-vm"
  resource_group_name             = azurerm_resource_group.lab.name
  location                        = var.location
  size                            = var.vm_size
  admin_username                  = local.admin_username
  disable_password_authentication = true
  network_interface_ids           = [azurerm_network_interface.k3s.id]
  custom_data                     = filebase64("${path.module}/cloud-init.yaml")
  patch_mode                      = "AutomaticByPlatform"
  patch_assessment_mode           = "AutomaticByPlatform"
  tags                            = local.tags

  admin_ssh_key {
    username   = local.admin_username
    public_key = trimspace(file(pathexpand(var.ssh_public_key_path)))
  }

  os_disk {
    caching              = "ReadWrite"
    disk_size_gb         = 64
    storage_account_type = "StandardSSD_LRS"
  }

  source_image_reference {
    publisher = "Canonical"
    offer     = "ubuntu-24_04-lts"
    sku       = "server"
    version   = var.ubuntu_image_version
  }

  boot_diagnostics {}

  depends_on = [azurerm_subnet_network_security_group_association.k3s]
}
