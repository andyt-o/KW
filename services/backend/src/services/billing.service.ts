// Stripe subscription checkout (hosted and embedded), checkout outcome, customer portal, and webhook handling for account billing.
import { Inject, Injectable } from "@nestjs/common";
import { randomBytes } from "node:crypto";
import Stripe from "stripe";
import { DATABASE, Database } from "../db/database";
import { APP_CONFIG } from "../config/config.module";
import type { AppConfig } from "../config/config";
import { WayTogetherError } from "../common/errors";
import { nowIso } from "../common/time";

export const STRIPE_CLIENT = "STRIPE_CLIENT";
export const STRIPE_API_VERSION = "2026-11-18.endive";

export interface BillingSession {
  url: string;
  expiresAt: string | null;
}

export interface EmbeddedCheckoutSession {
  sessionId: string;
  clientSecret: string;
  publishableKey: string;
  expiresAt: string;
}

export interface CheckoutSessionStatus {
  sessionId: string;
  status: CheckoutOutcomeStatus;
  paymentStatus: CheckoutPaymentStatus;
  planTier: "free" | "paid";
}

export type CheckoutOutcomeStatus = "open" | "complete" | "expired";
export type CheckoutPaymentStatus = "paid" | "unpaid" | "no_payment_required";

interface BillingRow {
  stripe_customer_id: string;
  stripe_subscription_id: string | null;
  status: Stripe.Subscription.Status | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean | number;
  updated_at?: string;
  plan_tier?: "free" | "paid";
}

const PAID_STATUSES = new Set<Stripe.Subscription.Status>(["active", "trialing"]);
const CLOSED_SUBSCRIPTION_STATUSES = new Set<Stripe.Subscription.Status>(["canceled", "incomplete_expired"]);
const CHECKOUT_SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const EMBEDDED_UI_MODE = "embedded_page";
const CHECKOUT_OUTCOME_STATUSES: readonly CheckoutOutcomeStatus[] = ["open", "complete", "expired"];
const CHECKOUT_PAYMENT_STATUSES: readonly CheckoutPaymentStatus[] = ["paid", "unpaid", "no_payment_required"];
const PUBLISHABLE_KEY_PATTERNS = {
  test: /^pk_test_[A-Za-z0-9]+$/,
  live: /^pk_live_[A-Za-z0-9]+$/,
} as const;

export function createStripeClient(config: AppConfig): Stripe | null {
  return config.stripeSecretKey === null
    ? null
    : new Stripe(config.stripeSecretKey, { apiVersion: STRIPE_API_VERSION, maxNetworkRetries: 2, timeout: 20000 });
}

@Injectable()
export class BillingService {
  private readonly checkoutInFlight = new Set<string>();
  private readonly embeddedInFlight = new Map<string, Promise<EmbeddedCheckoutSession>>();

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(STRIPE_CLIENT) private readonly stripe: Stripe | null,
  ) {}

  async createCheckoutSession(userId: string): Promise<BillingSession> {
    if (this.checkoutInFlight.has(userId)) {
      throw new WayTogetherError(409, "CHECKOUT_IN_PROGRESS", "A checkout session is already being prepared.");
    }
    this.checkoutInFlight.add(userId);
    try {
      return await this.createCheckoutSessionOnce(userId);
    } finally {
      this.checkoutInFlight.delete(userId);
    }
  }

  private async createCheckoutSessionOnce(userId: string): Promise<BillingSession> {
    const stripe = this.requireStripe();
    const priceId = this.requirePriceId();
    const user = await this.requireUser(userId);
    const current = await this.loadBillingRow(userId);
    this.assertNotSubscribed(current);
    if (current?.status === "incomplete" && current.updated_at && Date.now() - Date.parse(current.updated_at) < CHECKOUT_SESSION_TTL_MS) {
      throw new WayTogetherError(409, "CHECKOUT_IN_PROGRESS", "An existing checkout session is still available. Try again after it expires.");
    }
    const customerId = await this.startCheckoutRecord(stripe, userId, user.email, current);
    try {
      const session = await stripe.checkout.sessions.create(
        {
          mode: "subscription",
          customer: customerId,
          client_reference_id: userId,
          metadata: { waytogether_user_id: userId },
          subscription_data: { metadata: { waytogether_user_id: userId } },
          line_items: [{ price: priceId, quantity: 1 }],
          ...this.automaticTaxParams(),
          success_url: this.billingReturnUrl(),
          cancel_url: this.billingReturnUrl(),
          integration_identifier: `waytogether_${randomSuffix()}`,
        },
        { idempotencyKey: `waytogether-checkout-${userId}-${String(Math.floor(Date.now() / 1000))}` },
      );
      if (session.url === null) {
        throw this.unavailable("Stripe did not return a usable checkout session.");
      }
      return { url: session.url, expiresAt: new Date(session.expires_at * 1000).toISOString() };
    } catch (error) {
      if (error instanceof WayTogetherError) {
        throw error;
      }
      throw this.unavailable("Stripe could not start checkout. Try again later.");
    }
  }

  async createEmbeddedCheckoutSession(userId: string): Promise<EmbeddedCheckoutSession> {
    const pending = this.embeddedInFlight.get(userId);
    if (pending) {
      return pending;
    }
    const attempt = this.createEmbeddedCheckoutSessionOnce(userId).finally(() => {
      this.embeddedInFlight.delete(userId);
    });
    this.embeddedInFlight.set(userId, attempt);
    return attempt;
  }

  private async createEmbeddedCheckoutSessionOnce(userId: string): Promise<EmbeddedCheckoutSession> {
    const stripe = this.requireStripe();
    const publishableKey = this.requirePublishableKey();
    const priceId = this.requirePriceId();
    const user = await this.requireUser(userId);
    const current = await this.loadBillingRow(userId);
    this.assertNotSubscribed(current);
    try {
      if (current) {
        await this.assertNoSettlingCheckout(stripe, userId, current);
        const open = await this.listCallerSessions(stripe, userId, current.stripe_customer_id, "open");
        const reusable = open.find((session) => isReusableEmbeddedSession(session, userId));
        if (reusable) {
          return this.embeddedResult(reusable, publishableKey);
        }
        for (const session of open) {
          await stripe.checkout.sessions.expire(session.id);
        }
      }
      const customerId = await this.startCheckoutRecord(stripe, userId, user.email, current);
      const session = await stripe.checkout.sessions.create(
        {
          ui_mode: EMBEDDED_UI_MODE,
          mode: "subscription",
          customer: customerId,
          client_reference_id: userId,
          metadata: { waytogether_user_id: userId },
          subscription_data: { metadata: { waytogether_user_id: userId } },
          line_items: [{ price: priceId, quantity: 1 }],
          ...this.automaticTaxParams(),
          return_url: `${this.config.webBaseUrl}/#/billing/return?session_id={CHECKOUT_SESSION_ID}`,
          integration_identifier: "waytogether_embedded_checkout",
        },
        { idempotencyKey: `waytogether-embedded-checkout-${userId}-${String(Math.floor(Date.now() / 1000))}` },
      );
      return this.embeddedResult(session, publishableKey);
    } catch (error) {
      if (error instanceof WayTogetherError) {
        throw error;
      }
      throw this.unavailable("Stripe could not start checkout. Try again later.");
    }
  }

  async getCheckoutSessionStatus(userId: string, sessionId: string): Promise<CheckoutSessionStatus> {
    const stripe = this.requireStripe();
    let session: Stripe.Checkout.Session;
    try {
      session = await stripe.checkout.sessions.retrieve(sessionId);
    } catch (error) {
      if (isMissingResource(error)) {
        throw new WayTogetherError(404, "NOT_FOUND", "The checkout session was not found.");
      }
      throw this.unavailable("Stripe could not read the checkout session. Try again later.");
    }
    if (session.client_reference_id !== userId) {
      throw new WayTogetherError(404, "NOT_FOUND", "The checkout session was not found.");
    }
    if (!isKnown(CHECKOUT_OUTCOME_STATUSES, session.status) || !isKnown(CHECKOUT_PAYMENT_STATUSES, session.payment_status)) {
      throw this.unavailable("Stripe returned an unexpected checkout session state.");
    }
    const row = await this.db.one<{ plan_tier: "free" | "paid" | null }>(
      "SELECT plan_tier FROM users WHERE id = $1 AND deleted_at IS NULL",
      [userId],
    );
    if (!row) {
      throw new WayTogetherError(404, "NOT_FOUND", "The account was not found.");
    }
    return {
      sessionId: session.id,
      status: session.status,
      paymentStatus: session.payment_status,
      planTier: row.plan_tier ?? "free",
    };
  }

  async createPortalSession(userId: string): Promise<BillingSession> {
    const stripe = this.requireStripe();
    const billing = await this.db.one<{ stripe_customer_id: string }>(
      "SELECT stripe_customer_id FROM billing_subscriptions WHERE user_id = $1",
      [userId],
    );
    if (!billing) {
      throw new WayTogetherError(404, "NOT_FOUND", "No billing account was found.");
    }
    try {
      const session = await stripe.billingPortal.sessions.create({
        customer: billing.stripe_customer_id,
        return_url: this.billingReturnUrl(),
      });
      return { url: session.url, expiresAt: null };
    } catch {
      throw this.unavailable("Stripe could not open billing settings. Try again later.");
    }
  }

  async getSubscription(userId: string): Promise<{
    planTier: "free" | "paid";
    status: Stripe.Subscription.Status | null;
    currentPeriodEnd: string | null;
    cancelAtPeriodEnd: boolean;
  }> {
    const row = await this.db.one<BillingRow>(
      `SELECT b.status, b.current_period_end, b.cancel_at_period_end, u.plan_tier
       FROM users u LEFT JOIN billing_subscriptions b ON b.user_id = u.id
       WHERE u.id = $1 AND u.deleted_at IS NULL`,
      [userId],
    );
    if (!row) {
      throw new WayTogetherError(404, "NOT_FOUND", "The account was not found.");
    }
    return {
      planTier: row.plan_tier ?? "free",
      status: row.status ?? null,
      currentPeriodEnd: row.current_period_end,
      cancelAtPeriodEnd: row.cancel_at_period_end === true || row.cancel_at_period_end === 1,
    };
  }

  async handleWebhook(rawBody: Buffer | undefined, signature: string | undefined): Promise<void> {
    const secret = this.config.stripeWebhookSecret;
    if (!rawBody || !signature || !secret) {
      throw new WayTogetherError(400, "INVALID_STRIPE_WEBHOOK", "A signed Stripe webhook is required.");
    }
    const stripe = this.requireStripe();
    let event: Stripe.Event;
    try {
      event = stripe.webhooks.constructEvent(rawBody, signature, secret);
    } catch {
      throw new WayTogetherError(400, "INVALID_STRIPE_WEBHOOK", "The Stripe webhook signature is invalid.");
    }
    const alreadyProcessed = await this.db.one<{ event_id: string }>(
      "SELECT event_id FROM stripe_webhook_events WHERE event_id = $1",
      [event.id],
    );
    if (alreadyProcessed) {
      return;
    }
    const candidate = await this.subscriptionFromEvent(stripe, event);
    await this.db.transaction(async (tx) => {
      const inserted = await tx.run(
        "INSERT INTO stripe_webhook_events (event_id, event_type, processed_at) VALUES ($1, $2, $3) ON CONFLICT (event_id) DO NOTHING",
        [event.id, event.type, nowIso()],
      );
      if (inserted === 0 || !candidate) {
        return;
      }
      const existing = await tx.one<{ stripe_subscription_id: string | null }>(
        "SELECT stripe_subscription_id FROM billing_subscriptions WHERE user_id = $1",
        [candidate.userId],
      );
      if (existing?.stripe_subscription_id && existing.stripe_subscription_id !== candidate.subscription.id) {
        return;
      }
      const paid = PAID_STATUSES.has(candidate.subscription.status);
      await tx.run(
        `INSERT INTO billing_subscriptions (user_id, stripe_customer_id, stripe_subscription_id, status, current_period_end, cancel_at_period_end, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (user_id) DO UPDATE SET stripe_customer_id = excluded.stripe_customer_id,
         stripe_subscription_id = excluded.stripe_subscription_id, status = excluded.status,
         current_period_end = excluded.current_period_end, cancel_at_period_end = excluded.cancel_at_period_end,
         updated_at = excluded.updated_at`,
        [
          candidate.userId,
          candidate.customerId,
          candidate.subscription.id,
          candidate.subscription.status,
          subscriptionPeriodEnd(candidate.subscription),
          candidate.subscription.cancel_at_period_end,
          nowIso(),
        ],
      );
      await tx.run("UPDATE users SET plan_tier = $1, updated_at = $2 WHERE id = $3", [paid ? "paid" : "free", nowIso(), candidate.userId]);
    });
  }

  private async subscriptionFromEvent(
    stripe: Stripe,
    event: Stripe.Event,
  ): Promise<{ userId: string; customerId: string; subscription: Stripe.Subscription } | null> {
    let subscriptionId: string | null = null;
    let customerId: string | null = null;
    let userId: string | null = null;
    if (event.type === "checkout.session.completed") {
      const session = event.data.object;
      subscriptionId = typeof session.subscription === "string" ? session.subscription : session.subscription?.id ?? null;
      customerId = typeof session.customer === "string" ? session.customer : session.customer?.id ?? null;
      userId = session.client_reference_id ?? session.metadata?.waytogether_user_id ?? null;
    } else if (event.type.startsWith("customer.subscription.")) {
      const subscriptionEvent = event.data.object as unknown as Stripe.Subscription;
      subscriptionId = subscriptionEvent.id;
      customerId = typeof subscriptionEvent.customer === "string" ? subscriptionEvent.customer : subscriptionEvent.customer.id;
    } else {
      return null;
    }
    if (!subscriptionId || !customerId) {
      return null;
    }
    const subscription = await stripe.subscriptions.retrieve(subscriptionId);
    if (userId === null) {
      const row = await this.db.one<{ user_id: string }>(
        "SELECT user_id FROM billing_subscriptions WHERE stripe_customer_id = $1",
        [customerId],
      );
      userId = row?.user_id ?? null;
    }
    return userId ? { userId, customerId, subscription } : null;
  }

  private async requireUser(userId: string): Promise<{ id: string; email: string | null }> {
    const user = await this.db.one<{ id: string; email: string | null }>(
      "SELECT id, email FROM users WHERE id = $1 AND deleted_at IS NULL",
      [userId],
    );
    if (!user) {
      throw new WayTogetherError(404, "NOT_FOUND", "The account was not found.");
    }
    return user;
  }

  private async loadBillingRow(userId: string): Promise<BillingRow | undefined> {
    return this.db.one<BillingRow>(
      "SELECT stripe_customer_id, stripe_subscription_id, status, current_period_end, cancel_at_period_end, updated_at FROM billing_subscriptions WHERE user_id = $1",
      [userId],
    );
  }

  private assertNotSubscribed(current: BillingRow | undefined): void {
    if (current?.status && PAID_STATUSES.has(current.status)) {
      throw new WayTogetherError(409, "SUBSCRIPTION_EXISTS", "Manage your current subscription from billing settings.");
    }
  }

  // Creates the Stripe customer when none exists and resets the billing row for a new checkout.
  private async startCheckoutRecord(
    stripe: Stripe,
    userId: string,
    email: string | null,
    current: BillingRow | undefined,
  ): Promise<string> {
    let customerId = current?.stripe_customer_id;
    if (!customerId) {
      const customer = await stripe.customers.create(
        { email: email ?? undefined, metadata: { waytogether_user_id: userId } },
        { idempotencyKey: `waytogether-customer-${userId}` },
      );
      customerId = customer.id;
    }
    const now = nowIso();
    await this.db.run(
      `INSERT INTO billing_subscriptions (user_id, stripe_customer_id, stripe_subscription_id, status, current_period_end, cancel_at_period_end, updated_at)
       VALUES ($1, $2, NULL, 'incomplete', NULL, false, $3)
       ON CONFLICT (user_id) DO UPDATE SET stripe_customer_id = excluded.stripe_customer_id,
       stripe_subscription_id = NULL, status = 'incomplete', current_period_end = NULL,
       cancel_at_period_end = false, updated_at = excluded.updated_at`,
      [userId, customerId, now],
    );
    return customerId;
  }

  // Throws CHECKOUT_IN_PROGRESS when a checkout of this account completed, its subscription is still live in Stripe,
  // and the billing row does not yet record that subscription (the webhook has not been processed).
  private async assertNoSettlingCheckout(stripe: Stripe, userId: string, current: BillingRow): Promise<void> {
    const completed = await this.listCallerSessions(stripe, userId, current.stripe_customer_id, "complete");
    for (const session of completed) {
      const subscriptionId = subscriptionIdOf(session);
      if (subscriptionId === null || subscriptionId === current.stripe_subscription_id) {
        continue;
      }
      const subscription = await stripe.subscriptions.retrieve(subscriptionId);
      if (!CLOSED_SUBSCRIPTION_STATUSES.has(subscription.status)) {
        throw new WayTogetherError(409, "CHECKOUT_IN_PROGRESS", "Your checkout is still being recorded. Wait for the outcome on the billing return page.");
      }
    }
  }

  private async listCallerSessions(
    stripe: Stripe,
    userId: string,
    customerId: string,
    status: CheckoutOutcomeStatus,
  ): Promise<Stripe.Checkout.Session[]> {
    const list = await stripe.checkout.sessions.list({ customer: customerId, status, limit: 100 });
    return list.data.filter((session) => session.client_reference_id === userId);
  }

  private embeddedResult(session: Stripe.Checkout.Session, publishableKey: string): EmbeddedCheckoutSession {
    if (!session.client_secret) {
      throw this.unavailable("Stripe did not return a usable checkout session.");
    }
    return {
      sessionId: session.id,
      clientSecret: session.client_secret,
      publishableKey,
      expiresAt: new Date(session.expires_at * 1000).toISOString(),
    };
  }

  private automaticTaxParams(): { automatic_tax?: { enabled: true } } {
    return this.config.stripeAutomaticTaxEnabled ? { automatic_tax: { enabled: true } } : {};
  }

  private billingReturnUrl(): string {
    return `${this.config.webBaseUrl}/#/billing`;
  }

  private requireStripe(): Stripe {
    if (!this.stripe) {
      throw this.unavailable("Stripe billing is not configured.");
    }
    return this.stripe;
  }

  private requirePriceId(): string {
    const priceId = this.config.stripePaidMonthlyPriceId;
    if (!priceId) {
      throw this.unavailable("The paid subscription price is not configured.");
    }
    return priceId;
  }

  private requirePublishableKey(): string {
    const key = this.config.stripePublishableKey;
    if (key === null || !PUBLISHABLE_KEY_PATTERNS[this.config.stripeMode].test(key)) {
      throw this.unavailable("The publishable key is missing or does not match the Stripe mode.");
    }
    return key;
  }

  private unavailable(message: string): WayTogetherError {
    return new WayTogetherError(503, "BILLING_UNAVAILABLE", message);
  }
}

function isReusableEmbeddedSession(session: Stripe.Checkout.Session, userId: string): boolean {
  return (
    session.ui_mode === EMBEDDED_UI_MODE &&
    session.client_reference_id === userId &&
    session.client_secret !== null &&
    session.expires_at * 1000 > Date.now()
  );
}

function isMissingResource(error: unknown): boolean {
  return error instanceof Stripe.errors.StripeError && (error.statusCode === 404 || error.code === "resource_missing");
}

function isKnown<T extends string>(allowed: readonly T[], value: string | null): value is T {
  return value !== null && (allowed as readonly string[]).includes(value);
}

function subscriptionIdOf(session: Stripe.Checkout.Session): string | null {
  return typeof session.subscription === "string" ? session.subscription : session.subscription?.id ?? null;
}

function randomSuffix(): string {
  return Array.from(randomBytes(8), (value) => String.fromCharCode(97 + (value % 26))).join("");
}

function subscriptionPeriodEnd(subscription: Stripe.Subscription): string | null {
  const ends = subscription.items.data
    .map((item) => item.current_period_end)
    .filter((value) => Number.isInteger(value))
    .sort((left, right) => left - right);
  const end = ends.at(0);
  return end === undefined ? null : new Date(end * 1000).toISOString();
}
