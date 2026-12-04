// Configuration tests for Stripe mode safety and optional billing settings.
import { describe, expect, it } from "vitest";
import { parseConfig } from "./config";

function config(overrides: Record<string, string> = {}) {
  const values: Record<string, string> = {
    NODE_ENV: "test",
    APP_SECRET: "test-secret-with-more-than-32-characters",
    ...overrides,
  };
  return parseConfig((key) => values[key]);
}

describe("Stripe configuration", () => {
  it("defaults to test mode with billing disabled and tax off", () => {
    const result = config();
    expect(result.stripeMode).toBe("test");
    expect(result.stripeSecretKey).toBeNull();
    expect(result.stripeWebhookSecret).toBeNull();
    expect(result.stripeAutomaticTaxEnabled).toBe(false);
  });

  it("accepts a sandbox restricted key in test mode", () => {
    expect(config({ STRIPE_SECRET_KEY: "rkcs_test_sandbox-key" }).stripeSecretKey).toBe("rkcs_test_sandbox-key");
  });

  it("rejects live keys in test mode and test keys in production", () => {
    expect(() => config({ STRIPE_SECRET_KEY: "sk_live_placeholder" })).toThrow("does not match STRIPE_MODE=test");
    expect(() =>
      config({ NODE_ENV: "production", APP_SECRET: "production-secret-with-more-than-32-characters", STRIPE_SECRET_KEY: "sk_test_placeholder" }),
    ).toThrow("does not match STRIPE_MODE=live");
  });

  it("reads the publishable key without failing startup when its prefix differs from the mode", () => {
    expect(config().stripePublishableKey).toBeNull();
    expect(config({ STRIPE_PUBLISHABLE_KEY: "pk_live_placeholder" }).stripePublishableKey).toBe("pk_live_placeholder");
  });

  it("parses the explicit tax toggle and rejects other values", () => {
    expect(config({ STRIPE_AUTOMATIC_TAX_ENABLED: "true" }).stripeAutomaticTaxEnabled).toBe(true);
    expect(() => config({ STRIPE_AUTOMATIC_TAX_ENABLED: "yes" })).toThrow("must be true or false");
  });
});
