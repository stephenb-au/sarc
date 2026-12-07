# Account guardrail: emails when forecast spend passes 80% of the monthly cap,
# and when actual spend passes 100%.
resource "aws_budgets_budget" "monthly" {
  count        = var.budget_email == "" ? 0 : 1
  name         = "sarc-monthly-cost"
  budget_type  = "COST"
  limit_amount = var.aws_budget_usd
  limit_unit   = "USD"
  time_unit    = "MONTHLY"

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 80
    threshold_type             = "PERCENTAGE"
    notification_type          = "FORECASTED"
    subscriber_email_addresses = [var.budget_email]
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 100
    threshold_type             = "PERCENTAGE"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = [var.budget_email]
  }
}

output "budget_name" {
  value = try(aws_budgets_budget.monthly[0].name, "none (SARC_BUDGET_EMAIL not set)")
}
