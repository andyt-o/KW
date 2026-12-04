<!-- Return page (#/billing/return?session_id=...): Stripe redirects here after checkout. Polls the checkout session and the account tier through lib/billing/checkout-return and shows the outcome. -->
<script lang="ts">
  import { getCheckoutStatus, getSubscription } from '../lib/api/billing';
  import { createPollControl, pollCheckoutOutcome, type CheckoutOutcome } from '../lib/billing/checkout-return';
  import { t } from '../lib/i18n';
  import type { MessageKey } from '../lib/i18n/en';
  import { router } from '../lib/router/router.svelte';
  import Notice from '../lib/ui/Notice.svelte';
  import PageHeader from '../lib/ui/PageHeader.svelte';
  import Section from '../lib/ui/Section.svelte';
  import Spinner from '../lib/ui/Spinner.svelte';

  type VisibleOutcome = Exclude<CheckoutOutcome, 'cancelled'>;

  interface OutcomeView {
    tone: 'success' | 'warning' | 'error';
    message: MessageKey;
    link: 'billing' | 'checkout' | null;
  }

  const OUTCOME_VIEWS: Record<VisibleOutcome, OutcomeView> = {
    paid: { tone: 'success', message: 'billing.return.paid', link: 'billing' },
    processing: { tone: 'warning', message: 'billing.return.processing', link: 'billing' },
    expired: { tone: 'warning', message: 'billing.return.expired', link: 'checkout' },
    'not-found': { tone: 'error', message: 'billing.return.notFound', link: 'billing' },
    error: { tone: 'error', message: 'billing.return.error', link: 'billing' },
  };

  let outcome = $state<VisibleOutcome | null>(null);

  $effect(() => {
    const sessionId = router.query.get('session_id') ?? '';
    const control = createPollControl();
    outcome = null;

    pollCheckoutOutcome({
      sessionId,
      getStatus: (id) => getCheckoutStatus(id),
      getSubscription: () => getSubscription(),
      wait: control.wait,
      isCancelled: control.isCancelled,
    })
      .then((result) => {
        if (!control.isCancelled() && result !== 'cancelled') {
          outcome = result;
        }
      })
      .catch(() => {
        if (!control.isCancelled()) {
          outcome = 'error';
        }
      });

    return () => control.cancel();
  });
</script>

<PageHeader title={t('billing.return.title')} description={t('billing.return.intro')} />

<Section title={t('billing.return.title')}>
  {#if outcome === null}
    <Spinner label={t('billing.return.checking')} />
  {:else}
    {@const view = OUTCOME_VIEWS[outcome]}
    <Notice tone={view.tone} message={t(view.message)} />
    <p class="actions">
      {#if view.link === 'billing'}
        <a class="link-button" href="#/billing">{t('billing.return.toBilling')}</a>
      {:else if view.link === 'checkout'}
        <a class="link-button" href="#/billing/checkout">{t('billing.return.toCheckout')}</a>
      {/if}
    </p>
  {/if}
</Section>

<style>
  .actions {
    margin: var(--space-4) 0 0;
  }
</style>
