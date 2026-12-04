// Unit tests for the checkout return polling in checkout-return.ts. Run by Vitest.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WayTogetherError } from '../api/client';
import type { BillingCheckoutSessionStatus, BillingSubscription } from '../api/generated';
import {
  createPollControl,
  isCheckoutSessionId,
  MAX_POLL_ATTEMPTS,
  POLL_INTERVAL_MS,
  pollCheckoutOutcome,
  type CheckoutPollDeps,
} from './checkout-return';

const SESSION_ID = 'cs_test_abc123';

function sessionStatus(overrides: Partial<BillingCheckoutSessionStatus> = {}): BillingCheckoutSessionStatus {
  return { sessionId: SESSION_ID, status: 'open', paymentStatus: 'unpaid', planTier: 'free', ...overrides };
}

function subscription(planTier: BillingSubscription['planTier']): BillingSubscription {
  return { planTier, status: null, currentPeriodEnd: null, cancelAtPeriodEnd: false };
}

function makeDeps(overrides: Partial<CheckoutPollDeps> = {}): CheckoutPollDeps {
  return {
    sessionId: SESSION_ID,
    getStatus: vi.fn(async () => sessionStatus()),
    getSubscription: vi.fn(async () => subscription('free')),
    wait: vi.fn(async () => {}),
    isCancelled: () => false,
    ...overrides,
  };
}

describe('isCheckoutSessionId', () => {
  it('accepts test and live session IDs', () => {
    expect(isCheckoutSessionId('cs_test_abc123')).toBe(true);
    expect(isCheckoutSessionId('cs_live_XYZ789')).toBe(true);
  });

  it('rejects missing, malformed, and oversized values', () => {
    expect(isCheckoutSessionId(null)).toBe(false);
    expect(isCheckoutSessionId('')).toBe(false);
    expect(isCheckoutSessionId('cs_test_')).toBe(false);
    expect(isCheckoutSessionId('cs_test_abc!')).toBe(false);
    expect(isCheckoutSessionId('pk_test_abc123')).toBe(false);
    expect(isCheckoutSessionId(`cs_test_${'a'.repeat(300)}`)).toBe(false);
  });
});

describe('pollCheckoutOutcome', () => {
  it.each([null, '', 'cs_test_', 'cs_test_abc!', 'pk_test_abc123', `cs_test_${'a'.repeat(300)}`])(
    'returns not-found for session ID %s without calling the API',
    async (sessionId) => {
      const deps = makeDeps({ sessionId: sessionId ?? '' });

      await expect(pollCheckoutOutcome(deps)).resolves.toBe('not-found');
      expect(deps.getStatus).not.toHaveBeenCalled();
      expect(deps.getSubscription).not.toHaveBeenCalled();
      expect(deps.wait).not.toHaveBeenCalled();
    },
  );

  it('stops after one read when the checkout status is paid', async () => {
    const deps = makeDeps({ getStatus: vi.fn(async () => sessionStatus({ status: 'complete', paymentStatus: 'paid', planTier: 'paid' })) });

    await expect(pollCheckoutOutcome(deps)).resolves.toBe('paid');
    expect(deps.getStatus).toHaveBeenCalledTimes(1);
    expect(deps.wait).not.toHaveBeenCalled();
  });

  it('stops when the account tier is paid even if the checkout status is not yet', async () => {
    const deps = makeDeps({ getSubscription: vi.fn(async () => subscription('paid')) });

    await expect(pollCheckoutOutcome(deps)).resolves.toBe('paid');
    expect(deps.getStatus).toHaveBeenCalledTimes(1);
    expect(deps.wait).not.toHaveBeenCalled();
  });

  it('polls at most MAX_POLL_ATTEMPTS times, 2 seconds apart, then reports processing', async () => {
    const deps = makeDeps();

    await expect(pollCheckoutOutcome(deps)).resolves.toBe('processing');
    expect(MAX_POLL_ATTEMPTS).toBe(5);
    expect(deps.getStatus).toHaveBeenCalledTimes(5);
    expect(deps.wait).toHaveBeenCalledTimes(4);
    expect(deps.wait).toHaveBeenCalledWith(POLL_INTERVAL_MS);
    expect(POLL_INTERVAL_MS).toBe(2000);
  });

  it('stops at the attempt where the payment becomes paid', async () => {
    const getStatus = vi
      .fn<CheckoutPollDeps['getStatus']>()
      .mockResolvedValueOnce(sessionStatus())
      .mockResolvedValueOnce(sessionStatus())
      .mockResolvedValueOnce(sessionStatus({ planTier: 'paid', status: 'complete' }));
    const deps = makeDeps({ getStatus });

    await expect(pollCheckoutOutcome(deps)).resolves.toBe('paid');
    expect(getStatus).toHaveBeenCalledTimes(3);
    expect(deps.wait).toHaveBeenCalledTimes(2);
  });

  it('stops when the checkout session expired', async () => {
    const deps = makeDeps({ getStatus: vi.fn(async () => sessionStatus({ status: 'expired' })) });

    await expect(pollCheckoutOutcome(deps)).resolves.toBe('expired');
    expect(deps.getStatus).toHaveBeenCalledTimes(1);
  });

  it('treats a 404 from the session lookup as not-found and stops', async () => {
    const deps = makeDeps({
      getStatus: vi.fn(async () => {
        throw new WayTogetherError('NOT_FOUND', 'Not found.', 404, null);
      }),
    });

    await expect(pollCheckoutOutcome(deps)).resolves.toBe('not-found');
    expect(deps.getStatus).toHaveBeenCalledTimes(1);
  });

  it('retries after a transient failure and reports paid when a later read succeeds', async () => {
    const getStatus = vi
      .fn<CheckoutPollDeps['getStatus']>()
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValueOnce(sessionStatus({ planTier: 'paid', status: 'complete' }));
    const deps = makeDeps({ getStatus });

    await expect(pollCheckoutOutcome(deps)).resolves.toBe('paid');
    expect(getStatus).toHaveBeenCalledTimes(2);
  });

  it('reports error when no attempt gets an answer', async () => {
    const deps = makeDeps({
      getStatus: vi.fn(async () => {
        throw new Error('unreachable');
      }),
    });

    await expect(pollCheckoutOutcome(deps)).resolves.toBe('error');
    expect(deps.getStatus).toHaveBeenCalledTimes(MAX_POLL_ATTEMPTS);
  });

  it('reports processing when some attempts answered and the rest failed', async () => {
    const getStatus = vi
      .fn<CheckoutPollDeps['getStatus']>()
      .mockRejectedValueOnce(new Error('timeout'))
      .mockResolvedValue(sessionStatus());
    const deps = makeDeps({ getStatus });

    await expect(pollCheckoutOutcome(deps)).resolves.toBe('processing');
  });

  it('returns cancelled without reading when the page is left before the first attempt', async () => {
    const deps = makeDeps({ isCancelled: () => true });

    await expect(pollCheckoutOutcome(deps)).resolves.toBe('cancelled');
    expect(deps.getStatus).not.toHaveBeenCalled();
  });
});

describe('createPollControl', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('resolves a pending wait and clears its timer on cancel', async () => {
    vi.useFakeTimers();
    const control = createPollControl();
    let resolved = false;

    const waiting = control.wait(POLL_INTERVAL_MS).then(() => {
      resolved = true;
    });
    expect(vi.getTimerCount()).toBe(1);

    control.cancel();
    await waiting;

    expect(resolved).toBe(true);
    expect(control.isCancelled()).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('resolves a wait after the delay when not cancelled', async () => {
    vi.useFakeTimers();
    const control = createPollControl();
    let resolved = false;

    const waiting = control.wait(POLL_INTERVAL_MS).then(() => {
      resolved = true;
    });
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS - 1);
    expect(resolved).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await waiting;
    expect(resolved).toBe(true);
    expect(control.isCancelled()).toBe(false);
  });
});
