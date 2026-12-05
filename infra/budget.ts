// AWS Budgets alarm: emails when forecast spend passes 80% of the monthly cap,
// and when actual spend passes 100%. Skipped if SARC_BUDGET_EMAIL is unset.
const email = process.env.SARC_BUDGET_EMAIL;
const limit = process.env.SARC_AWS_BUDGET_USD ?? "10";

export const budget = email
  ? new aws.budgets.Budget("MonthlyCost", {
      budgetType: "COST",
      timeUnit: "MONTHLY",
      limitAmount: limit,
      limitUnit: "USD",
      notifications: [
        {
          comparisonOperator: "GREATER_THAN",
          threshold: 80,
          thresholdType: "PERCENTAGE",
          notificationType: "FORECASTED",
          subscriberEmailAddresses: [email],
        },
        {
          comparisonOperator: "GREATER_THAN",
          threshold: 100,
          thresholdType: "PERCENTAGE",
          notificationType: "ACTUAL",
          subscriberEmailAddresses: [email],
        },
      ],
    })
  : undefined;
