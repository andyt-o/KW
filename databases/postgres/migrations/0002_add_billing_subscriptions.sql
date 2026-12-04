-- Stripe subscription state and webhook idempotency records.
-- Rollback drops billing_subscriptions and stripe_webhook_events and permanently discards stored billing links.

BEGIN;

CREATE TABLE billing_subscriptions (
    user_id                 uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    stripe_customer_id      text NOT NULL UNIQUE,
    stripe_subscription_id  text UNIQUE,
    status                  text NOT NULL CHECK (status IN (
                                'incomplete', 'incomplete_expired', 'trialing', 'active',
                                'past_due', 'canceled', 'unpaid', 'paused'
                            )),
    current_period_end      timestamptz,
    cancel_at_period_end    boolean NOT NULL DEFAULT false,
    updated_at              timestamptz NOT NULL
);

CREATE TABLE stripe_webhook_events (
    event_id        text PRIMARY KEY,
    event_type      text NOT NULL,
    processed_at    timestamptz NOT NULL
);

COMMIT;

-- rollback:
-- BEGIN;
-- DROP TABLE IF EXISTS stripe_webhook_events;
-- DROP TABLE IF EXISTS billing_subscriptions;
-- COMMIT;
