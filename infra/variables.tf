variable "region" {
  type    = string
  default = "ap-southeast-2"
}

variable "aws_profile" {
  type    = string
  default = "sarc"
}

variable "stage" {
  type    = string
  default = "dev"
}

variable "budget_email" {
  description = "Email for the AWS Budgets alarm. Empty = no alarm. Set via SARC_BUDGET_EMAIL in .env."
  type        = string
  default     = ""
}

variable "aws_budget_usd" {
  description = "Monthly AWS cost cap in USD that the alarm watches."
  type        = string
  default     = "10"
}
