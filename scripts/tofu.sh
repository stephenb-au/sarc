#!/bin/sh
# Runs OpenTofu in a folder with .env loaded and mapped to OpenTofu variables.
# Usage: scripts/tofu.sh <folder> <tofu args...>
set -eu
cd "$(dirname "$0")/.."
if [ -f .env ]; then set -a; . ./.env; set +a; fi
export AWS_PROFILE="${AWS_PROFILE:-sarc}"
export TF_VAR_aws_profile="$AWS_PROFILE"
export TF_VAR_budget_email="${SARC_BUDGET_EMAIL:-}"
export TF_VAR_aws_budget_usd="${SARC_AWS_BUDGET_USD:-10}"
dir="$1"; shift
exec tofu -chdir="$dir" "$@"
