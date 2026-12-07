locals {
  prefix = "msapp-dev-${var.suffix}"
  tags = {
    project     = "microservices-application"
    environment = "dev"
    owner       = var.owner_tag
    managed-by  = "terraform"
  }
  subnets = {
    AzureBastionSubnet = "10.42.0.0/26"
    ops                = "10.42.1.0/27"
    jenkins-controller = "10.42.1.32/27"
    jenkins-agent      = "10.42.1.64/27"
    aks                = "10.42.4.0/23"
    private-endpoints  = "10.42.8.0/27"
  }
  ssh_sources = {
    ops                = [local.subnets.AzureBastionSubnet]
    jenkins-controller = [local.subnets.ops]
    jenkins-agent      = [local.subnets.ops, local.subnets.jenkins-controller]
  }
}

resource "azurerm_resource_group" "bootstrap" {
  name     = "${local.prefix}-bootstrap-rg"
  location = var.location
  tags     = local.tags
}

resource "azurerm_resource_group" "platform" {
  name     = "${local.prefix}-platform-rg"
  location = var.location
  tags     = local.tags
}

resource "azurerm_virtual_network" "lab" {
  name                = "${local.prefix}-vnet"
  resource_group_name = azurerm_resource_group.bootstrap.name
  location            = var.location
  address_space       = ["10.42.0.0/16"]
  tags                = local.tags
}

resource "azurerm_subnet" "lab" {
  for_each = local.subnets

  name                            = each.key
  resource_group_name             = azurerm_resource_group.bootstrap.name
  virtual_network_name            = azurerm_virtual_network.lab.name
  address_prefixes                = [each.value]
  default_outbound_access_enabled = false
}

resource "azurerm_network_security_group" "vm" {
  for_each = local.ssh_sources

  name                = "${local.prefix}-${each.key}-nsg"
  resource_group_name = azurerm_resource_group.bootstrap.name
  location            = var.location
  tags                = local.tags

  security_rule {
    name                       = "AllowSshFromApprovedSubnets"
    priority                   = 100
    direction                  = "Inbound"
    access                     = "Allow"
    protocol                   = "Tcp"
    source_port_range          = "*"
    destination_port_range     = "22"
    source_address_prefixes    = each.value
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

resource "azurerm_subnet_network_security_group_association" "vm" {
  for_each = local.ssh_sources

  subnet_id                 = azurerm_subnet.lab[each.key].id
  network_security_group_id = azurerm_network_security_group.vm[each.key].id
}

resource "azurerm_public_ip" "gateway" {
  for_each = toset(["bastion", "nat"])

  name                = "${local.prefix}-${each.key}-pip"
  resource_group_name = azurerm_resource_group.bootstrap.name
  location            = var.location
  allocation_method   = "Static"
  sku                 = "Standard"
  tags                = local.tags
}

resource "azurerm_nat_gateway" "lab" {
  name                = "${local.prefix}-nat"
  resource_group_name = azurerm_resource_group.bootstrap.name
  location            = var.location
  sku_name            = "Standard"
  tags                = local.tags
}

resource "azurerm_nat_gateway_public_ip_association" "egress" {
  nat_gateway_id       = azurerm_nat_gateway.lab.id
  public_ip_address_id = azurerm_public_ip.gateway["nat"].id
}

resource "azurerm_subnet_nat_gateway_association" "egress" {
  for_each = toset(["ops", "jenkins-controller", "jenkins-agent", "aks"])

  subnet_id      = azurerm_subnet.lab[each.key].id
  nat_gateway_id = azurerm_nat_gateway.lab.id

  depends_on = [azurerm_nat_gateway_public_ip_association.egress]
}

resource "azurerm_bastion_host" "lab" {
  name                = "${local.prefix}-bastion"
  resource_group_name = azurerm_resource_group.bootstrap.name
  location            = var.location
  sku                 = "Standard"
  tunneling_enabled   = true
  tags                = local.tags

  ip_configuration {
    name                 = "bastion"
    subnet_id            = azurerm_subnet.lab["AzureBastionSubnet"].id
    public_ip_address_id = azurerm_public_ip.gateway["bastion"].id
  }
}

module "ops" {
  source = "../modules/private-linux-vm"

  name                 = "${local.prefix}-ops"
  resource_group_name  = azurerm_resource_group.bootstrap.name
  location             = var.location
  subnet_id            = azurerm_subnet.lab["ops"].id
  size                 = "Standard_B2s"
  admin_username       = var.admin_username
  ssh_public_key       = trimspace(file(pathexpand(var.ssh_public_key_path)))
  ubuntu_image_version = var.ubuntu_image_version
  tags                 = local.tags

  depends_on = [azurerm_subnet_network_security_group_association.vm, azurerm_subnet_nat_gateway_association.egress]
}
