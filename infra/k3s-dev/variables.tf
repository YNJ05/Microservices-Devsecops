variable "subscription_id" {
  type        = string
  description = "Azure subscription selected for the K3s lab."
}

variable "location" {
  type        = string
  description = "Azure region where the candidate VM SKU was verified."
  default     = "francecentral"
}

variable "suffix" {
  type        = string
  description = "Unique suffix used to name the lab and its registry."
  validation {
    condition     = can(regex("^[a-z0-9]{4,8}$", var.suffix))
    error_message = "Use 4 to 8 lowercase letters and digits."
  }
}

variable "vm_size" {
  type        = string
  description = "VM SKU authorized for the subscription in the chosen region."
}

variable "ssh_source_cidr" {
  type        = string
  description = "The operator's current public IPv4 address as a /32 CIDR."
  validation {
    condition     = can(cidrnetmask(var.ssh_source_cidr)) && endswith(var.ssh_source_cidr, "/32")
    error_message = "Use one IPv4 host address with a /32 suffix."
  }
}

variable "ssh_public_key_path" {
  type        = string
  description = "Path to the operator's OpenSSH public key."
}

variable "ubuntu_image_version" {
  type        = string
  description = "Exact version of Canonical:ubuntu-24_04-lts:server in the chosen region."
  validation {
    condition     = can(regex("^[0-9]+\\.[0-9]+\\.[0-9]+$", var.ubuntu_image_version)) && var.ubuntu_image_version != "0.0.0"
    error_message = "Set a Marketplace image version listed in the chosen Azure region."
  }
}
