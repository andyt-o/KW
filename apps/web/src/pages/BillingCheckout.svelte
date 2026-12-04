<!-- Checkout page (#/billing/checkout): creates an embedded Stripe Checkout session and mounts it in the page. Calls createBillingEmbeddedCheckoutSession and loads Stripe.js through lib/billing/stripe-loader. -->
<script lang="ts">
  import { createEmbeddedCheckout } from '../lib/api/billing';
  import { WayTogetherError } from '../lib/api/client';
  import { loadStripe, StripeLoadError, type EmbeddedCheckout } from '../lib/billing/stripe-loader';
  import { t } from '../lib/i18n';
  import type { MessageKey } from '../lib/i18n/en';
  import { connection } from '../lib/net/online.svelte';
  import Button from '../lib/ui/Button.svelte';
  import Notice from '../lib/ui/Notice.svelte';
  import PageHeader from '../lib/ui/PageHeader.svelte';
  import Section from '../lib/ui/Section.svelte';
  import Spinner from '../lib/ui/Spinner.svelte';

  type CheckoutFailure = 'alreadySubscribed' | 'inProgress' | 'unavailable' | 'script' | 'network' | 'generic';

  const FAILURE_MESSAGES: Record<CheckoutFailure, MessageKey> = {
    alreadySubscribed: 'billing.checkout.alreadySubscribed',
    inProgress: 'billing.checkout.inProgress',
    unavailable: 'billing.checkout.unavailable',
    script: 'billing.checkout.scriptFailed',
    network: 'billing.checkout.offline',
    generic: 'error.generic',
  };

  let attempt = $state(0);
  let phase = $state<'loading' | 'ready' | 'error'>('loading');
  let failure = $state<CheckoutFailure | null>(null);
  let container = $state<HTMLDivElement | undefined>(undefined);

  function classify(error: unknown): CheckoutFailure {
    if (error instanceof StripeLoadError) {
      return 'script';
    }
    if (error instanceof WayTogetherError) {
      if (error.code === 'SUBSCRIPTION_EXISTS') {
        return 'alreadySubscribed';
      }
      if (error.code === 'CHECKOUT_IN_PROGRESS') {
        return 'inProgress';
      }
      if (error.code === 'BILLING_UNAVAILABLE' || error.status === 503) {
        return 'unavailable';
      }
      if (error.code === 'NETWORK_ERROR') {
        return 'network';
      }
    }
    return 'generic';
  }

  function retry(): void {
    attempt += 1;
  }

  $effect(() => {
    void attempt;
    let active = true;
    let checkout: EmbeddedCheckout | null = null;
    phase = 'loading';
    failure = null;

    (async () => {
      try {
        const session = await createEmbeddedCheckout();
        if (!active) {
          return;
        }
        const stripe = await loadStripe(session.publishableKey);
        if (!active) {
          return;
        }
        const created = await stripe.createEmbeddedCheckoutPage({ clientSecret: session.clientSecret });
        if (!active || container === undefined) {
          created.destroy();
          return;
        }
        checkout = created;
        created.mount(container);
        phase = 'ready';
      } catch (error) {
        if (!active) {
          return;
        }
        failure = classify(error);
        phase = 'error';
      }
    })();

    return () => {
      active = false;
      checkout?.destroy();
      checkout = null;
    };
  });
</script>

<PageHeader title={t('billing.checkout.title')} description={t('billing.checkout.intro')} />

{#if !connection.online}
  <Notice tone="warning" message={t('billing.checkout.offline')} />
{/if}

{#if failure}
  <Notice tone="error" message={t(FAILURE_MESSAGES[failure])} />
  <p class="actions">
    {#if failure === 'alreadySubscribed' || failure === 'inProgress'}
      <a class="link-button" href="#/billing">{t('billing.checkout.toBilling')}</a>
    {:else}
      <Button variant="secondary" onclick={retry}>{t('billing.retry')}</Button>
    {/if}
  </p>
{/if}

<Section title={t('billing.checkout.title')}>
  {#if phase === 'loading'}
    <Spinner label={t('billing.checkout.loading')} />
  {/if}
  <div class="checkout-slot" bind:this={container} role="group" aria-label={t('billing.checkout.formLabel')}></div>
</Section>

<style>
  .checkout-slot {
    min-height: 12rem;
  }

  .actions {
    margin: 0 0 var(--space-4);
  }
</style>
