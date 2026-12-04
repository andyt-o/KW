// Injects Stripe.js once and creates Stripe instances from it. Used by BillingCheckout.svelte.
export const STRIPE_JS_URL = 'https://js.stripe.com/endive/stripe.js';

const PUBLISHABLE_KEY = /^pk_(test|live)_[A-Za-z0-9]+$/;

export interface EmbeddedCheckout {
  mount(element: HTMLElement): void;
  unmount(): void;
  destroy(): void;
}

export interface StripeInstance {
  createEmbeddedCheckoutPage(options: { clientSecret: string }): Promise<EmbeddedCheckout>;
}

export type StripeFactory = (publishableKey: string) => StripeInstance;

export interface ScriptElement {
  addEventListener(type: 'load' | 'error', listener: () => void): void;
  remove(): void;
}

export interface StripeScriptHost {
  findScript(src: string): ScriptElement | null;
  appendScript(src: string): ScriptElement;
  readFactory(): StripeFactory | undefined;
}

export class StripeLoadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StripeLoadError';
  }
}

export function createStripeLoader(
  host: () => StripeScriptHost,
  src: string = STRIPE_JS_URL,
): (publishableKey: string) => Promise<StripeInstance> {
  let pendingFactory: Promise<StripeFactory> | null = null;

  function loadFactory(): Promise<StripeFactory> {
    if (pendingFactory) {
      return pendingFactory;
    }
    const current = host();
    const loaded = current.readFactory();
    if (loaded) {
      pendingFactory = Promise.resolve(loaded);
      return pendingFactory;
    }
    pendingFactory = new Promise<StripeFactory>((resolve, reject) => {
      const script = current.findScript(src) ?? current.appendScript(src);
      script.addEventListener('load', () => {
        const factory = current.readFactory();
        if (factory) {
          resolve(factory);
          return;
        }
        pendingFactory = null;
        reject(new StripeLoadError('Stripe.js loaded without its Stripe factory.'));
      });
      script.addEventListener('error', () => {
        pendingFactory = null;
        script.remove();
        reject(new StripeLoadError('Stripe.js could not be loaded.'));
      });
    });
    return pendingFactory;
  }

  return async (publishableKey: string): Promise<StripeInstance> => {
    if (!PUBLISHABLE_KEY.test(publishableKey)) {
      throw new StripeLoadError('The publishable key is not valid.');
    }
    const factory = await loadFactory();
    return factory(publishableKey);
  };
}

function browserHost(): StripeScriptHost {
  return {
    findScript(src) {
      const script = document.querySelector<HTMLScriptElement>(`script[src="${src}"]`);
      return script ? adapt(script) : null;
    },
    appendScript(src) {
      const script = document.createElement('script');
      script.src = src;
      script.async = true;
      document.head.append(script);
      return adapt(script);
    },
    readFactory() {
      return (window as unknown as { Stripe?: StripeFactory }).Stripe;
    },
  };
}

function adapt(script: HTMLScriptElement): ScriptElement {
  return {
    addEventListener: (type, listener) => script.addEventListener(type, listener),
    remove: () => script.remove(),
  };
}

export const loadStripe = createStripeLoader(browserHost);
