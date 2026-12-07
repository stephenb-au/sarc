terraform {
  required_version = ">= 1.13"
  required_providers {
    aws = {
      source  = "hashicorp/aws" # MPL-2.0, served from registry.opentofu.org
      version = "~> 6.75"
    }
  }
  # Settings live in infra/backend.hcl (git-ignored; see backend.hcl.example).
  # use_lockfile gives S3-native state locking, no DynamoDB table needed.
  backend "s3" {}
}

provider "aws" {
  region  = var.region
  profile = var.aws_profile
  default_tags {
    tags = { Project = "sarc", Stage = var.stage, ManagedBy = "opentofu" }
  }
}
