variable "subscription_id" {
  type        = string
  description = "Azure subscription selected for the lightweight AKS + ACR lab."
}

variable "location" {
  type        = string
  description = "Azure region where the AKS node SKU is available within the 4 vCPU quota."
  default     = "swedencentral"
}

variable "suffix" {
  type        = string
  description = "Unique suffix used to name the lab and its ACR registry."
  validation {
    condition     = can(regex("^[a-z0-9]{4,8}$", var.suffix))
    error_message = "Use 4 to 8 lowercase letters and digits."
  }
}

variable "vm_size" {
  type        = string
  description = "AKS node VM SKU (<= 4 vCPUs to fit subscription quota)."
  default     = "Standard_D4s_v5"
}

variable "node_zones" {
  type        = list(string)
  description = "Availability zones allowed for the node SKU in the chosen region."
  default     = ["1"]
}

variable "kubernetes_version" {
  type        = string
  description = "Supported AKS Kubernetes version in the selected region."
  default     = "1.36.5"
  validation {
    condition     = can(regex("^1\\.[0-9]+\\.[0-9]+$", var.kubernetes_version))
    error_message = "Provide a Kubernetes patch version from az aks get-versions."
  }
}

variable "authorized_ip_ranges" {
  type        = list(string)
  description = "CIDR ranges allowed to reach the AKS API server (e.g. operator public IP /32)."
  default     = []
}

variable "alert_email" {
  type        = string
  description = "Optional email address for Azure Monitor alert notifications."
  default     = ""
}
