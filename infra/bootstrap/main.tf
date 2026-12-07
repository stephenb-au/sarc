# One-time setup: the S3 bucket that holds OpenTofu state for infra/.
# This folder keeps its own small state file locally (git-ignored).
# Run: pnpm infra:bootstrap

terraform {
  required_version = ">= 1.13"
  required_providers {
    aws = {
      source  = "hashicorp/aws" # MPL-2.0, served from registry.opentofu.org
      version = "~> 6.75"
    }
  }
}

variable "region" {
  type    = string
  default = "ap-southeast-2"
}

variable "aws_profile" {
  type    = string
  default = "sarc"
}

provider "aws" {
  region  = var.region
  profile = var.aws_profile
  default_tags {
    tags = { Project = "sarc", ManagedBy = "opentofu" }
  }
}

data "aws_caller_identity" "current" {}

resource "aws_s3_bucket" "state" {
  bucket = "sarc-tfstate-${data.aws_caller_identity.current.account_id}"
  lifecycle {
    prevent_destroy = true
  }
}

resource "aws_s3_bucket_versioning" "state" {
  bucket = aws_s3_bucket.state.id
  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "state" {
  bucket = aws_s3_bucket.state.id
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_public_access_block" "state" {
  bucket                  = aws_s3_bucket.state.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

output "backend_hcl" {
  description = "Paste into infra/backend.hcl (git-ignored)."
  value       = <<-EOT
    bucket       = "${aws_s3_bucket.state.id}"
    key          = "sarc/dev.tfstate"
    region       = "${var.region}"
    profile      = "${var.aws_profile}"
    encrypt      = true
    use_lockfile = true
  EOT
}
