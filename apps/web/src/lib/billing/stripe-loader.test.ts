// Unit tests for the Stripe.js loader in stripe-loader.ts. Run by Vitest with a fake script host.
import { describe, expect, it, vi } from 'vitest';
import {
  createStripeLoader,
  STRIPE_JS_URL,
  StripeLoadError,
  type ScriptElement,
  type StripeFactory,
  type StripeInstance,
  type StripeScriptHost,
} from './stripe-loader';

interface FakeScript {
  element: ScriptElement;
  remove: ReturnType<typeof vi.fn>;
  fire(type: 'load' | 'error'): void;
}

function fakeScript(): FakeScript {
  const listeners: Record<'load' | 'error', Array<() => void>> = { load: [], error: [] };
  const remove = vi.fn();
  return {
    remove,
    element: {
      addEventListener: (type, listener) => {
        listeners[type].push(listener);
      },
      remove,
    },
    fire: (type) => {
      for (const listener of listeners[type]) {
        listener();
      }
    },
  };
}

function fakeInstance(): StripeInstance {
  return { createEmbeddedCheckoutPage: vi.fn() };
}

function fakeHost(initialFactory?: StripeFactory) {
  const state: { factory: StripeFactory | undefined; script: FakeScript | null } = {
    factory: initialFactory,
    script: null,
  };
  const findScript = vi.fn((): ScriptElement | null => null);
  const appendScript = vi.fn((): ScriptElement => {
    state.script = fakeScript();
    return state.script.element;
  });
  const host: StripeScriptHost = {
    findScript,
    appendScript,
    readFactory: () => state.factory,
  };
  return { host, state, findScript, appendScript };
}

const VALID_KEY = 'pk_test_abc123';

describe('createStripeLoader', () => {
  it('injects one script for concurrent loads and resolves both with the Stripe instance', async () => {
    const instance = fakeInstance();
    const factory = vi.fn<StripeFactory>(() => instance);
    const { host, state, appendScript } = fakeHost();
    const loader = createStripeLoader(() => host, STRIPE_JS_URL);

    const first = loader(VALID_KEY);
    const second = loader(VALID_KEY);
    expect(appendScript).toHaveBeenCalledTimes(1);
    expect(appendScript).toHaveBeenCalledWith(STRIPE_JS_URL);

    state.factory = factory;
    state.script?.fire('load');

    await expect(first).resolves.toBe(instance);
    await expect(second).resolves.toBe(instance);
    expect(factory).toHaveBeenCalledWith(VALID_KEY);
  });

  it('does not inject again after a successful load', async () => {
    const instance = fakeInstance();
    const { host, state, appendScript } = fakeHost();
    const loader = createStripeLoader(() => host, STRIPE_JS_URL);

    const pending = loader(VALID_KEY);
    state.factory = vi.fn<StripeFactory>(() => instance);
    state.script?.fire('load');
    await pending;

    await expect(loader(VALID_KEY)).resolves.toBe(instance);
    expect(appendScript).toHaveBeenCalledTimes(1);
  });

  it('reuses a Stripe factory that is already present without touching the script', async () => {
    const instance = fakeInstance();
    const factory = vi.fn<StripeFactory>(() => instance);
    const { host, findScript, appendScript } = fakeHost(factory);
    const loader = createStripeLoader(() => host, STRIPE_JS_URL);

    await expect(loader(VALID_KEY)).resolves.toBe(instance);
    await expect(loader(VALID_KEY)).resolves.toBe(instance);
    expect(findScript).not.toHaveBeenCalled();
    expect(appendScript).not.toHaveBeenCalled();
    expect(factory).toHaveBeenCalledTimes(2);
  });

  it('rejects an invalid publishable key without loading the script', async () => {
    const { host, appendScript } = fakeHost();
    const loader = createStripeLoader(() => host, STRIPE_JS_URL);

    await expect(loader('sk_test_abc123')).rejects.toBeInstanceOf(StripeLoadError);
    await expect(loader('pk_test_')).rejects.toBeInstanceOf(StripeLoadError);
    expect(appendScript).not.toHaveBeenCalled();
  });

  it('removes the script on error and injects it again on retry', async () => {
    const instance = fakeInstance();
    const { host, state, appendScript } = fakeHost();
    const loader = createStripeLoader(() => host, STRIPE_JS_URL);

    const failed = loader(VALID_KEY);
    const failedScript = state.script;
    failedScript?.fire('error');

    await expect(failed).rejects.toBeInstanceOf(StripeLoadError);
    expect(failedScript?.remove).toHaveBeenCalledTimes(1);

    const retried = loader(VALID_KEY);
    expect(appendScript).toHaveBeenCalledTimes(2);

    state.factory = vi.fn<StripeFactory>(() => instance);
    state.script?.fire('load');
    await expect(retried).resolves.toBe(instance);
  });

  it('rejects when the script loads without defining the Stripe factory', async () => {
    const { host, state } = fakeHost();
    const loader = createStripeLoader(() => host, STRIPE_JS_URL);

    const pending = loader(VALID_KEY);
    state.script?.fire('load');

    await expect(pending).rejects.toBeInstanceOf(StripeLoadError);
  });
});
