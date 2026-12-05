/// <reference path="./.sst/platform/config.d.ts" />

export default $config({
  app(input) {
    return {
      name: "sarc",
      home: "aws",
      removal: input?.stage === "production" ? "retain" : "remove",
      protect: input?.stage === "production",
      providers: {
        // Credentials come from AWS_PROFILE (AWS Agent Toolkit / `aws login`).
        aws: { region: "ap-southeast-2" },
      },
    };
  },
  async run() {
    // Account guardrail first. Dashboard and optional API come in a later phase.
    const { budget } = await import("./infra/budget");
    return { budget: budget?.name };
  },
});
