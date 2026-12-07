terraform {
  required_version = ">= 1.14.8, < 2.0.0"

  required_providers {
    azurerm = {
      source  = "hashicorp/azurerm"
      version = "5.14.0"
    }
  }

  backend "azurerm" {
    use_azuread_auth = true
    use_cli          = true
    container_name   = "tfstate-dev"
    key              = "platform.tfstate"
  }
}

provider "azurerm" {
  subscription_id                 = var.bootstrap.subscription_id
  resource_provider_registrations = "none"

  features {
    key_vault {
      purge_soft_delete_on_destroy    = false
      recover_soft_deleted_key_vaults = false
    }
  }
}
