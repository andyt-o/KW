// Stripe billing service tests for signature verification, idempotency, entitlements, and checkout races.
import { afterEach, describe, expect, it, vi } from "vitest";
import Stripe from "stripe";
import { SqliteDatabase } from "../db/sqlite.database";
import { parseConfig } from "../config/config";
import { call, createHarness, createUser, type Harness } from "../test-support/harness";
import { BillingService, createStripeClient, STRIPE_API_VERSION } from "./billing.service";

const WEBHOOK_SECRET = "whsec_unit_test_secret";
const PUBLISHABLE_KEY = "pk_test_unitTestKey";
const EMBEDDED_RETURN_URL = "https://waytogether.example/#/billing/return?session_id={CHECKOUT_SESSION_ID}";

function config(overrides: Record<string, string | undefined> = {}) {
  const values: Record<string, string | undefined> = {
    NODE_ENV: "test",
    APP_SECRET: "test-secret-with-more-than-32-characters",
    STRIPE_SECRET_KEY: "sk_test_unit_test_key",
    STRIPE_PUBLISHABLE_KEY: PUBLISHABLE_KEY,
    STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
    STRIPE_PAID_MONTHLY_PRICE_ID: "price_unit_test",
    WEB_BASE_URL: "https://waytogether.example",
    ...overrides,
  };
  return parseConfig((key) => values[key]);
}

function stripeResponse<T extends object>(value: T): Stripe.Response<T> {
  return Object.assign(value, { lastResponse: { headers: {}, requestId: "req_test", statusCode: 200 } });
}

function subscription(status: Stripe.Subscription.Status): Stripe.Subscription {
  return {
    id: "sub_test",
    object: "subscription",
    customer: "cus_test",
    status,
    cancel_at_period_end: false,
    items: { data: [{ current_period_end: 1_800_000_000 }] },
  } as unknown as Stripe.Subscription;
}

function event(id: string, type: string, object: unknown): Stripe.Event {
  return {
    id,
    object: "event",
    api_version: "2026-09-30.endive",
    created: 1_800_000_000,
    data: { object },
    livemode: false,
    pending_webhooks: 1,
    request: { id: null, idempotency_key: null },
    type,
  } as unknown as Stripe.Event;
}

async function database(): Promise<SqliteDatabase> {
  const db = SqliteDatabase.open(":memory:");
  await db.run(
    "INSERT INTO users (id, username, email, created_at, updated_at) VALUES ($1, $2, $3, $4, $4)",
    ["user_test", "user_test", "billing@example.com", new Date().toISOString()],
  );
  return db;
}

function signedEvent(stripe: Stripe, input: Stripe.Event): { body: Buffer; signature: string } {
  const payload = JSON.stringify(input);
  return {
    body: Buffer.from(payload),
    signature: stripe.webhooks.generateTestHeaderString({ payload, secret: WEBHOOK_SECRET }),
  };
}

describe("BillingService Stripe webhooks", () => {
  const databases: SqliteDatabase[] = [];

  afterEach(async () => {
    await Promise.all(databases.splice(0).map((db) => db.close()));
    vi.restoreAllMocks();
  });

  it("validates signatures and updates the user tier from the current subscription state", async () => {
    const db = await database();
    databases.push(db);
    const stripe = new Stripe("sk_test_unit_test_key");
    vi.spyOn(stripe.subscriptions, "retrieve").mockResolvedValue(
      stripeResponse(subscription("active")),
    );
    await db.run(
      `INSERT INTO billing_subscriptions (user_id, stripe_customer_id, stripe_subscription_id, status, current_period_end, cancel_at_period_end, updated_at)
       VALUES ($1, $2, NULL, 'incomplete', NULL, false, $3)`,
      ["user_test", "cus_test", new Date().toISOString()],
    );
    const service = new BillingService(db, config(), stripe);
    const input = event("evt_active", "customer.subscription.updated", subscription("past_due"));
    const signed = signedEvent(stripe, input);

    await service.handleWebhook(signed.body, signed.signature);

    const user = await db.one<{ plan_tier: string }>("SELECT plan_tier FROM users WHERE id = $1", ["user_test"]);
    const stored = await db.one<{ status: string; stripe_subscription_id: string }>(
      "SELECT status, stripe_subscription_id FROM billing_subscriptions WHERE user_id = $1",
      ["user_test"],
    );
    expect(user?.plan_tier).toBe("paid");
    expect(stored).toEqual({ status: "active", stripe_subscription_id: "sub_test" });
  });

  it("rejects invalid signatures without recording an event", async () => {
    const db = await database();
    databases.push(db);
    const stripe = new Stripe("sk_test_unit_test_key");
    const service = new BillingService(db, config(), stripe);

    await expect(service.handleWebhook(Buffer.from("{}"), "t=1,v1=bad")).rejects.toMatchObject({ status: 400 });
    expect(await db.one("SELECT event_id FROM stripe_webhook_events")).toBeUndefined();
  });

  it("handles duplicate webhook deliveries once", async () => {
    const db = await database();
    databases.push(db);
    const stripe = new Stripe("sk_test_unit_test_key");
    const retrieve = vi.spyOn(stripe.subscriptions, "retrieve").mockResolvedValue(
      stripeResponse(subscription("active")),
    );
    await db.run(
      `INSERT INTO billing_subscriptions (user_id, stripe_customer_id, stripe_subscription_id, status, current_period_end, cancel_at_period_end, updated_at)
       VALUES ($1, $2, NULL, 'incomplete', NULL, false, $3)`,
      ["user_test", "cus_test", new Date().toISOString()],
    );
    const service = new BillingService(db, config(), stripe);
    const signed = signedEvent(stripe, event("evt_duplicate", "customer.subscription.created", subscription("active")));

    await service.handleWebhook(signed.body, signed.signature);
    await service.handleWebhook(signed.body, signed.signature);

    expect(retrieve).toHaveBeenCalledTimes(1);
    expect(await db.all("SELECT event_id FROM stripe_webhook_events")).toHaveLength(1);
  });

  it("acknowledges unsupported events without fetching Stripe resources", async () => {
    const db = await database();
    databases.push(db);
    const stripe = new Stripe("sk_test_unit_test_key");
    const retrieve = vi.spyOn(stripe.subscriptions, "retrieve");
    const service = new BillingService(db, config(), stripe);
    const signed = signedEvent(stripe, event("evt_ignored", "payment_intent.succeeded", { id: "pi_test" }));

    await service.handleWebhook(signed.body, signed.signature);

    expect(retrieve).not.toHaveBeenCalled();
    expect(await db.all("SELECT event_id FROM stripe_webhook_events")).toHaveLength(1);
  });

  it.each(["past_due", "canceled", "unpaid"] as const)("downgrades accounts for %s subscriptions", async (status) => {
    const db = await database();
    databases.push(db);
    const stripe = new Stripe("sk_test_unit_test_key");
    vi.spyOn(stripe.subscriptions, "retrieve").mockResolvedValue(
      stripeResponse(subscription(status)),
    );
    await db.run(
      `INSERT INTO billing_subscriptions (user_id, stripe_customer_id, stripe_subscription_id, status, current_period_end, cancel_at_period_end, updated_at)
       VALUES ($1, $2, NULL, 'incomplete', NULL, false, $3)`,
      ["user_test", "cus_test", new Date().toISOString()],
    );
    const service = new BillingService(db, config(), stripe);
    const signed = signedEvent(stripe, event(`evt_${status}`, "customer.subscription.updated", subscription("active")));

    await service.handleWebhook(signed.body, signed.signature);

    const user = await db.one<{ plan_tier: string }>("SELECT plan_tier FROM users WHERE id = $1", ["user_test"]);
    expect(user?.plan_tier).toBe("free");
  });
});

describe("billing route access", () => {
  let harness: Harness;

  afterEach(async () => {
    await harness.close();
  });

  it("requires an account session for checkout, portal, and subscription status", async () => {
    harness = await createHarness();

    expect((await call(harness, "POST", "/billing/checkout-sessions")).status).toBe(401);
    expect((await call(harness, "POST", "/billing/portal-sessions")).status).toBe(401);
    expect((await call(harness, "GET", "/billing/subscription")).status).toBe(401);
    expect((await call(harness, "POST", "/billing/embedded-checkout-sessions")).status).toBe(401);
    expect((await call(harness, "GET", "/billing/checkout-sessions/cs_test_abc")).status).toBe(401);
  });

  it("rejects malformed checkout session ids before any Stripe call", async () => {
    harness = await createHarness();
    const session = await createUser(harness, "billing-route@example.com", "billing_route");

    const reply = await call(harness, "GET", "/billing/checkout-sessions/not-a-session", { cookies: session.cookies });

    expect(reply.status).toBe(422);
  });

  it("accepts webhook requests without a browser CSRF header and rejects unsigned payloads", async () => {
    harness = await createHarness();
    const server = harness.app.getHttpAdapter().getInstance();
    const response = await server.inject({
      method: "POST",
      url: "/v1/webhooks/stripe",
      headers: { "content-type": "application/json" },
      payload: "{}",
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ error: { code: "INVALID_STRIPE_WEBHOOK" } });
  });
});

describe("BillingService checkout and portal", () => {
  const databases: SqliteDatabase[] = [];

  afterEach(async () => {
    await Promise.all(databases.splice(0).map((db) => db.close()));
    vi.restoreAllMocks();
  });

  it("returns a hosted Checkout URL and blocks duplicate pending sessions", async () => {
    const db = await database();
    databases.push(db);
    const stripe = new Stripe("sk_test_unit_test_key");
    let releaseCustomer: ((value: Stripe.Response<Stripe.Customer>) => void) | undefined;
    const customerPromise = new Promise<Stripe.Response<Stripe.Customer>>((resolve) => {
      releaseCustomer = resolve;
    });
    const createCustomer = vi.spyOn(stripe.customers, "create").mockReturnValue(customerPromise);
    const session = {
      id: "cs_test",
      url: "https://checkout.stripe.com/test",
      expires_at: Math.floor(Date.now() / 1000) + 3600,
    } as Stripe.Checkout.Session;
    const createSession = vi.spyOn(stripe.checkout.sessions, "create").mockResolvedValue(
      stripeResponse(session),
    );
    const service = new BillingService(db, config(), stripe);
    const first = service.createCheckoutSession("user_test");
    await expect(service.createCheckoutSession("user_test")).rejects.toMatchObject({ status: 409 });
    releaseCustomer?.(stripeResponse({ id: "cus_test" } as Stripe.Customer));

    await expect(first).resolves.toMatchObject({ url: "https://checkout.stripe.com/test" });
    expect(createCustomer).toHaveBeenCalledTimes(1);
    expect(createSession).toHaveBeenCalledTimes(1);
  });

  it("sends the hosted checkout and portal return URLs to the billing page", async () => {
    const db = await database();
    databases.push(db);
    const stripe = new Stripe("sk_test_unit_test_key");
    vi.spyOn(stripe.customers, "create").mockResolvedValue(stripeResponse({ id: "cus_test" } as Stripe.Customer));
    const createSession = vi.spyOn(stripe.checkout.sessions, "create").mockResolvedValue(
      stripeResponse({ id: "cs_test", url: "https://checkout.stripe.com/test", expires_at: 1_800_000_000 } as Stripe.Checkout.Session),
    );
    const createPortal = vi.spyOn(stripe.billingPortal.sessions, "create").mockResolvedValue(
      stripeResponse({ url: "https://billing.stripe.com/test" } as Stripe.BillingPortal.Session),
    );
    await db.run(
      `INSERT INTO billing_subscriptions (user_id, stripe_customer_id, stripe_subscription_id, status, current_period_end, cancel_at_period_end, updated_at)
       VALUES ($1, $2, NULL, 'incomplete', NULL, false, $3)`,
      ["user_test", "cus_test", new Date(0).toISOString()],
    );
    const service = new BillingService(db, config(), stripe);

    await service.createCheckoutSession("user_test");
    await service.createPortalSession("user_test");

    const hostedParams = createSession.mock.calls[0]?.[0];
    expect(hostedParams).toMatchObject({
      success_url: "https://waytogether.example/#/billing",
      cancel_url: "https://waytogether.example/#/billing",
    });
    expect(hostedParams).not.toHaveProperty("ui_mode");
    expect(createPortal.mock.calls[0]?.[0]).toMatchObject({ return_url: "https://waytogether.example/#/billing" });
  });

  it("creates a hosted portal for an account with a Stripe customer", async () => {
    const db = await database();
    databases.push(db);
    const stripe = new Stripe("sk_test_unit_test_key");
    await db.run(
      `INSERT INTO billing_subscriptions (user_id, stripe_customer_id, stripe_subscription_id, status, current_period_end, cancel_at_period_end, updated_at)
       VALUES ($1, $2, NULL, 'incomplete', NULL, false, $3)`,
      ["user_test", "cus_test", new Date().toISOString()],
    );
    vi.spyOn(stripe.billingPortal.sessions, "create").mockResolvedValue(
      stripeResponse({ url: "https://billing.stripe.com/test" } as Stripe.BillingPortal.Session),
    );
    const service = new BillingService(db, config(), stripe);

    await expect(service.createPortalSession("user_test")).resolves.toEqual({
      url: "https://billing.stripe.com/test",
      expiresAt: null,
    });
  });
});

type SessionList = ReturnType<Stripe["checkout"]["sessions"]["list"]>;

function sessionList(data: Stripe.Checkout.Session[]): SessionList {
  return Promise.resolve({ object: "list", data, has_more: false, url: "/v1/checkout/sessions" }) as unknown as SessionList;
}

function checkoutSession(overrides: Record<string, unknown> = {}): Stripe.Checkout.Session {
  return {
    id: "cs_test_embedded",
    object: "checkout.session",
    client_reference_id: "user_test",
    client_secret: "cs_test_embedded_secret",
    customer: "cus_test",
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    mode: "subscription",
    payment_status: "unpaid",
    status: "open",
    subscription: null,
    ui_mode: "embedded_page",
    url: null,
    ...overrides,
  } as unknown as Stripe.Checkout.Session;
}

async function recordBilling(db: SqliteDatabase, values: { status: string; subscriptionId: string | null }): Promise<void> {
  await db.run(
    `INSERT INTO billing_subscriptions (user_id, stripe_customer_id, stripe_subscription_id, status, current_period_end, cancel_at_period_end, updated_at)
     VALUES ($1, $2, $3, $4, NULL, false, $5)`,
    ["user_test", "cus_test", values.subscriptionId, values.status, new Date().toISOString()],
  );
}

describe("BillingService embedded checkout", () => {
  const databases: SqliteDatabase[] = [];

  afterEach(async () => {
    await Promise.all(databases.splice(0).map((db) => db.close()));
    vi.restoreAllMocks();
  });

  async function setup(overrides: Record<string, string | undefined> = {}) {
    const db = await database();
    databases.push(db);
    const stripe = new Stripe("sk_test_unit_test_key");
    const service = new BillingService(db, config(overrides), stripe);
    return { db, stripe, service };
  }

  it("creates an embedded_page session with the configured price and the embedded return URL", async () => {
    const { db, stripe, service } = await setup();
    const createCustomer = vi.spyOn(stripe.customers, "create").mockResolvedValue(stripeResponse({ id: "cus_test" } as Stripe.Customer));
    vi.spyOn(stripe.checkout.sessions, "list").mockImplementation(() => sessionList([]));
    const expiresAt = Math.floor(Date.now() / 1000) + 3600;
    const createSession = vi.spyOn(stripe.checkout.sessions, "create").mockResolvedValue(
      stripeResponse(checkoutSession({ expires_at: expiresAt })),
    );

    const result = await service.createEmbeddedCheckoutSession("user_test");

    expect(result).toEqual({
      sessionId: "cs_test_embedded",
      clientSecret: "cs_test_embedded_secret",
      publishableKey: PUBLISHABLE_KEY,
      expiresAt: new Date(expiresAt * 1000).toISOString(),
    });
    expect(createCustomer).toHaveBeenCalledTimes(1);
    const params = createSession.mock.calls[0]?.[0] as Stripe.Checkout.SessionCreateParams;
    expect(params).toMatchObject({
      ui_mode: "embedded_page",
      mode: "subscription",
      customer: "cus_test",
      client_reference_id: "user_test",
      line_items: [{ price: "price_unit_test", quantity: 1 }],
      return_url: EMBEDDED_RETURN_URL,
    });
    expect(params).not.toHaveProperty("success_url");
    expect(params).not.toHaveProperty("cancel_url");
    expect(await db.one<{ status: string }>("SELECT status FROM billing_subscriptions WHERE user_id = $1", ["user_test"])).toEqual({
      status: "incomplete",
    });
  });

  it("returns the same open embedded session on a second call and creates no new one", async () => {
    const { db, stripe, service } = await setup();
    await recordBilling(db, { status: "incomplete", subscriptionId: null });
    const open = checkoutSession();
    vi.spyOn(stripe.checkout.sessions, "list").mockImplementation((params) =>
      sessionList(params?.status === "open" ? [open] : []),
    );
    const createSession = vi.spyOn(stripe.checkout.sessions, "create");
    const expire = vi.spyOn(stripe.checkout.sessions, "expire");

    const result = await service.createEmbeddedCheckoutSession("user_test");

    expect(result).toMatchObject({ sessionId: "cs_test_embedded", clientSecret: "cs_test_embedded_secret" });
    expect(result.expiresAt).toBe(new Date(open.expires_at * 1000).toISOString());
    expect(createSession).not.toHaveBeenCalled();
    expect(expire).not.toHaveBeenCalled();
  });

  it("expires an open hosted session before creating the embedded session", async () => {
    const { db, stripe, service } = await setup();
    await recordBilling(db, { status: "incomplete", subscriptionId: null });
    const hosted = checkoutSession({ id: "cs_test_hosted", ui_mode: "hosted_page", client_secret: null, url: "https://checkout.stripe.com/hosted" });
    vi.spyOn(stripe.checkout.sessions, "list").mockImplementation((params) =>
      sessionList(params?.status === "open" ? [hosted] : []),
    );
    const expire = vi.spyOn(stripe.checkout.sessions, "expire").mockResolvedValue(stripeResponse({ ...hosted, status: "expired" }));
    const createSession = vi.spyOn(stripe.checkout.sessions, "create").mockResolvedValue(stripeResponse(checkoutSession()));

    const result = await service.createEmbeddedCheckoutSession("user_test");

    expect(expire).toHaveBeenCalledWith("cs_test_hosted");
    expect(expire.mock.invocationCallOrder[0]).toBeLessThan(createSession.mock.invocationCallOrder[0] ?? Infinity);
    expect(createSession.mock.calls[0]?.[0]).toMatchObject({ ui_mode: "embedded_page" });
    expect(result.sessionId).toBe("cs_test_embedded");
  });

  it("rejects with SUBSCRIPTION_EXISTS for an active or trialing subscription without calling Stripe", async () => {
    const { db, stripe, service } = await setup();
    await recordBilling(db, { status: "trialing", subscriptionId: "sub_test" });
    const list = vi.spyOn(stripe.checkout.sessions, "list");
    const createSession = vi.spyOn(stripe.checkout.sessions, "create");

    await expect(service.createEmbeddedCheckoutSession("user_test")).rejects.toMatchObject({
      status: 409,
      code: "SUBSCRIPTION_EXISTS",
    });
    expect(list).not.toHaveBeenCalled();
    expect(createSession).not.toHaveBeenCalled();
  });

  it("rejects with CHECKOUT_IN_PROGRESS when a completed checkout's live subscription is not recorded yet", async () => {
    const { db, stripe, service } = await setup();
    await recordBilling(db, { status: "incomplete", subscriptionId: null });
    const completed = checkoutSession({ id: "cs_test_done", status: "complete", payment_status: "paid", client_secret: null, subscription: "sub_test" });
    vi.spyOn(stripe.checkout.sessions, "list").mockImplementation((params) =>
      sessionList(params?.status === "complete" ? [completed] : []),
    );
    vi.spyOn(stripe.subscriptions, "retrieve").mockResolvedValue(stripeResponse(subscription("active")));
    const createSession = vi.spyOn(stripe.checkout.sessions, "create");

    await expect(service.createEmbeddedCheckoutSession("user_test")).rejects.toMatchObject({
      status: 409,
      code: "CHECKOUT_IN_PROGRESS",
    });
    expect(createSession).not.toHaveBeenCalled();
  });

  it("does not block on a completed checkout whose subscription Stripe has already closed", async () => {
    const { db, stripe, service } = await setup();
    await recordBilling(db, { status: "incomplete", subscriptionId: null });
    const completed = checkoutSession({ id: "cs_test_old", status: "complete", payment_status: "paid", client_secret: null, subscription: "sub_old" });
    vi.spyOn(stripe.checkout.sessions, "list").mockImplementation((params) =>
      sessionList(params?.status === "complete" ? [completed] : []),
    );
    vi.spyOn(stripe.subscriptions, "retrieve").mockResolvedValue(stripeResponse(subscription("canceled")));
    vi.spyOn(stripe.checkout.sessions, "create").mockResolvedValue(stripeResponse(checkoutSession()));

    await expect(service.createEmbeddedCheckoutSession("user_test")).resolves.toMatchObject({ sessionId: "cs_test_embedded" });
  });

  it("returns 503 BILLING_UNAVAILABLE when the publishable key is missing and calls no Stripe API", async () => {
    const { stripe, service } = await setup({ STRIPE_PUBLISHABLE_KEY: undefined });
    const createCustomer = vi.spyOn(stripe.customers, "create");

    await expect(service.createEmbeddedCheckoutSession("user_test")).rejects.toMatchObject({
      status: 503,
      code: "BILLING_UNAVAILABLE",
    });
    expect(createCustomer).not.toHaveBeenCalled();
  });

  it("returns 503 BILLING_UNAVAILABLE when the publishable key prefix does not match STRIPE_MODE", async () => {
    const { stripe, service } = await setup({ STRIPE_PUBLISHABLE_KEY: "pk_live_unitTestKey" });
    const createCustomer = vi.spyOn(stripe.customers, "create");

    await expect(service.createEmbeddedCheckoutSession("user_test")).rejects.toMatchObject({
      status: 503,
      code: "BILLING_UNAVAILABLE",
    });
    expect(createCustomer).not.toHaveBeenCalled();
  });

  it("maps a failed Stripe session creation to 503 BILLING_UNAVAILABLE", async () => {
    const { stripe, service } = await setup();
    vi.spyOn(stripe.customers, "create").mockResolvedValue(stripeResponse({ id: "cus_test" } as Stripe.Customer));
    vi.spyOn(stripe.checkout.sessions, "list").mockImplementation(() => sessionList([]));
    vi.spyOn(stripe.checkout.sessions, "create").mockRejectedValue(new Error("network down"));

    await expect(service.createEmbeddedCheckoutSession("user_test")).rejects.toMatchObject({
      status: 503,
      code: "BILLING_UNAVAILABLE",
    });
  });

  it("pins the Stripe API version on the client", () => {
    expect(STRIPE_API_VERSION).toBe("2026-11-18.endive");
    expect(createStripeClient(config({ STRIPE_SECRET_KEY: "sk_test_unit_test_key" }))?.getApiField("version")).toBe(
      "2026-11-18.endive",
    );
    expect(createStripeClient(config({ STRIPE_SECRET_KEY: undefined }))).toBeNull();
  });
});

describe("BillingService checkout status", () => {
  const databases: SqliteDatabase[] = [];

  afterEach(async () => {
    await Promise.all(databases.splice(0).map((db) => db.close()));
    vi.restoreAllMocks();
  });

  it("returns the Stripe status and the database tier without changing any tier or row", async () => {
    const db = await database();
    databases.push(db);
    const stripe = new Stripe("sk_test_unit_test_key");
    await recordBilling(db, { status: "incomplete", subscriptionId: null });
    const before = await db.all("SELECT * FROM billing_subscriptions");
    const retrieve = vi.spyOn(stripe.checkout.sessions, "retrieve").mockResolvedValue(
      stripeResponse(checkoutSession({ status: "complete", payment_status: "paid", subscription: "sub_test" })),
    );
    const createSession = vi.spyOn(stripe.checkout.sessions, "create");
    const service = new BillingService(db, config(), stripe);

    const result = await service.getCheckoutSessionStatus("user_test", "cs_test_embedded");

    expect(result).toEqual({ sessionId: "cs_test_embedded", status: "complete", paymentStatus: "paid", planTier: "free" });
    expect(retrieve).toHaveBeenCalledWith("cs_test_embedded");
    expect(createSession).not.toHaveBeenCalled();
    expect(await db.one<{ plan_tier: string }>("SELECT plan_tier FROM users WHERE id = $1", ["user_test"])).toEqual({ plan_tier: "free" });
    expect(await db.all("SELECT * FROM billing_subscriptions")).toEqual(before);
  });

  it("reports the paid tier from the database and leaves it unchanged", async () => {
    const db = await database();
    databases.push(db);
    const stripe = new Stripe("sk_test_unit_test_key");
    await recordBilling(db, { status: "active", subscriptionId: "sub_test" });
    await db.run("UPDATE users SET plan_tier = 'paid' WHERE id = $1", ["user_test"]);
    vi.spyOn(stripe.checkout.sessions, "retrieve").mockResolvedValue(
      stripeResponse(checkoutSession({ status: "complete", payment_status: "paid", subscription: "sub_test" })),
    );
    const service = new BillingService(db, config(), stripe);

    await expect(service.getCheckoutSessionStatus("user_test", "cs_test_embedded")).resolves.toMatchObject({ planTier: "paid" });
    expect(await db.one<{ plan_tier: string }>("SELECT plan_tier FROM users WHERE id = $1", ["user_test"])).toEqual({ plan_tier: "paid" });
  });

  it("returns 404 for a session that another account started", async () => {
    const db = await database();
    databases.push(db);
    const stripe = new Stripe("sk_test_unit_test_key");
    vi.spyOn(stripe.checkout.sessions, "retrieve").mockResolvedValue(
      stripeResponse(checkoutSession({ client_reference_id: "user_other", status: "complete", payment_status: "paid" })),
    );
    const service = new BillingService(db, config(), stripe);

    await expect(service.getCheckoutSessionStatus("user_test", "cs_test_embedded")).rejects.toMatchObject({
      status: 404,
      code: "NOT_FOUND",
    });
  });

  it("returns 404 when Stripe reports the session as missing", async () => {
    const db = await database();
    databases.push(db);
    const stripe = new Stripe("sk_test_unit_test_key");
    vi.spyOn(stripe.checkout.sessions, "retrieve").mockRejectedValue(
      new Stripe.errors.StripeInvalidRequestError({
        type: "invalid_request_error",
        code: "resource_missing",
        message: "No such checkout.session",
        statusCode: 404,
      }),
    );
    const service = new BillingService(db, config(), stripe);

    await expect(service.getCheckoutSessionStatus("user_test", "cs_test_missing")).rejects.toMatchObject({
      status: 404,
      code: "NOT_FOUND",
    });
  });
});

describe("BillingService embedded webhook", () => {
  const databases: SqliteDatabase[] = [];

  afterEach(async () => {
    await Promise.all(databases.splice(0).map((db) => db.close()));
    vi.restoreAllMocks();
  });

  it("activates the paid tier from checkout.session.completed for an embedded session", async () => {
    const db = await database();
    databases.push(db);
    const stripe = new Stripe("sk_test_unit_test_key");
    await recordBilling(db, { status: "incomplete", subscriptionId: null });
    vi.spyOn(stripe.subscriptions, "retrieve").mockResolvedValue(stripeResponse(subscription("active")));
    const service = new BillingService(db, config(), stripe);
    const completed = {
      ...checkoutSession({ status: "complete", payment_status: "paid", subscription: "sub_test", client_secret: null }),
    };
    const signed = signedEvent(stripe, event("evt_embedded_completed", "checkout.session.completed", completed));

    await service.handleWebhook(signed.body, signed.signature);

    expect(await db.one<{ plan_tier: string }>("SELECT plan_tier FROM users WHERE id = $1", ["user_test"])).toEqual({ plan_tier: "paid" });
  });
});
