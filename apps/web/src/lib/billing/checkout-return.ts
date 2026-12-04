// Validates the checkout session ID and polls its outcome and the account tier for the return page. Used by BillingReturn.svelte. Never sets a tier (requirements 24.23.2, 24.23.19).
import type { BillingCheckoutSessionStatus, BillingSubscription } from '../api/generated';
import { WayTogetherError } from '../api/client';

export const CHECKOUT_SESSION_ID = /^cs_(test|live)_[A-Za-z0-9]+$/;
const MAX_SESSION_ID_LENGTH = 255;
export const MAX_POLL_ATTEMPTS = 5;
export const POLL_INTERVAL_MS = 2000;

export type CheckoutOutcome = 'paid' | 'processing' | 'expired' | 'not-found' | 'error' | 'cancelled';

export function isCheckoutSessionId(value: string | null): value is string {
  return value !== null && value.length <= MAX_SESSION_ID_LENGTH && CHECKOUT_SESSION_ID.test(value);
}

export interface CheckoutPollDeps {
  sessionId: string;
  getStatus: (sessionId: string) => Promise<BillingCheckoutSessionStatus>;
  getSubscription: () => Promise<BillingSubscription>;
  wait: (ms: number) => Promise<void>;
  isCancelled: () => boolean;
}

interface AttemptReading {
  status: BillingCheckoutSessionStatus;
  paid: boolean;
}

function isNotFound(error: unknown): boolean {
  return error instanceof WayTogetherError && error.status === 404;
}

async function readOnce(deps: CheckoutPollDeps): Promise<AttemptReading> {
  const status = await deps.getStatus(deps.sessionId);
  const subscription = await deps.getSubscription();
  return {
    status,
    paid: status.planTier === 'paid' || subscription.planTier === 'paid',
  };
}

export async function pollCheckoutOutcome(deps: CheckoutPollDeps): Promise<CheckoutOutcome> {
  if (!isCheckoutSessionId(deps.sessionId)) {
    return 'not-found';
  }
  let answered = false;
  for (let attempt = 1; attempt <= MAX_POLL_ATTEMPTS; attempt += 1) {
    if (attempt > 1) {
      await deps.wait(POLL_INTERVAL_MS);
    }
    if (deps.isCancelled()) {
      return 'cancelled';
    }
    let reading: AttemptReading;
    try {
      reading = await readOnce(deps);
    } catch (error) {
      if (isNotFound(error)) {
        return 'not-found';
      }
      continue;
    }
    if (deps.isCancelled()) {
      return 'cancelled';
    }
    answered = true;
    if (reading.paid) {
      return 'paid';
    }
    if (reading.status.status === 'expired') {
      return 'expired';
    }
  }
  return answered ? 'processing' : 'error';
}

export interface PollControl {
  wait(ms: number): Promise<void>;
  isCancelled(): boolean;
  cancel(): void;
}

export function createPollControl(): PollControl {
  let cancelled = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let release: (() => void) | null = null;
  return {
    isCancelled: () => cancelled,
    wait: (ms) =>
      new Promise<void>((resolve) => {
        release = resolve;
        timer = setTimeout(() => {
          timer = null;
          release = null;
          resolve();
        }, ms);
      }),
    cancel: () => {
      cancelled = true;
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      release?.();
      release = null;
    },
  };
}
