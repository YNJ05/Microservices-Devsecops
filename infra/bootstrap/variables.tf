variable "subscription_id" {
  type        = string
  description = "Azure subscription selected by the operator."
}

variable "location" {
  type        = string
  description = "Azure region verified against your subscription."
  default     = "francecentral"
}

variable "suffix" {
  type        = string
  description = "Globally unique four- to eight-character suffix for the lab."
  validation {
    condition     = can(regex("^[a-z0-9]{4,8}$", var.suffix))
    error_message = "Use 4 to 8 lowercase letters and digits."
  }
}

variable "owner_tag" {
  type        = string
  description = "Team or owner label used to track lab costs."
}

variable "operator_object_id" {
  type        = string
  description = "Entra object ID of the operator who will open the remote state and manage Key Vault secrets."
}

variable "admin_username" {
  type        = string
  description = "Linux administrator name for the three VMs."
  default     = "azureops"
}

variable "ssh_public_key_path" {
  type        = string
  description = "Path to a public OpenSSH key. The private key stays on the workstation."
}

variable "ubuntu_image_version" {
  type        = string
  description = "Exact version of Canonical:ubuntu-24_04-lts:server in the selected region."
  validation {
    condition     = can(regex("^[0-9]+\\.[0-9]+\\.[0-9]+$", var.ubuntu_image_version))
    error_message = "Set a numeric Marketplace image version from the selected Azure region."
  }
}
