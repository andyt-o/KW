<!-- Subscription page (#/billing): current tier and status, plan limits from docs/plans.md, and the upgrade or manage actions. Calls getBillingSubscription and createBillingPortalSession. -->
<script lang="ts">
  import { onMount } from 'svelte';
  import { createPortalSession, getSubscription } from '../lib/api/billing';
  import { WayTogetherError } from '../lib/api/client';
  import type { BillingSubscription } from '../lib/api/generated';
  import { t } from '../lib/i18n';
  import type { MessageKey } from '../lib/i18n/en';
  import { limitRows, PLAN_TIERS, priceLabel } from '../lib/billing/plan-limits';
  import Button from '../lib/ui/Button.svelte';
  import { describeError } from '../lib/ui/errors';
  import { formatDate } from '../lib/ui/format';
  import Notice from '../lib/ui/Notice.svelte';
  import PageHeader from '../lib/ui/PageHeader.svelte';
  import Section from '../lib/ui/Section.svelte';
  import Spinner from '../lib/ui/Spinner.svelte';

  type SubscriptionStatus = NonNullable<BillingSubscription['status']>;

  const STATUS_LABELS: Record<SubscriptionStatus, MessageKey> = {
    active: 'billing.status.active',
    trialing: 'billing.status.trialing',
    past_due: 'billing.status.past_due',
    canceled: 'billing.status.canceled',
    unpaid: 'billing.status.unpaid',
    paused: 'billing.status.paused',
    incomplete: 'billing.status.incomplete',
    incomplete_expired: 'billing.status.incomplete_expired',
  };

  let subscription = $state<BillingSubscription | null>(null);
  let loaded = $state(false);
  let failure = $state<string | null>(null);
  let actionFailure = $state<string | null>(null);
  let managing = $state(false);

  function statusLabel(value: BillingSubscription['status']): string {
    if (value === null) {
      return t('billing.status.none');
    }
    return t(STATUS_LABELS[value]);
  }

  function isHttpsUrl(value: string): boolean {
    try {
      return new URL(value).protocol === 'https:';
    } catch {
      return false;
    }
  }

  async function load(): Promise<void> {
    failure = null;
    try {
      subscription = await getSubscription();
    } catch (error) {
      failure = describeError(error);
    } finally {
      loaded = true;
    }
  }

  async function openPortal(): Promise<void> {
    actionFailure = null;
    managing = true;
    try {
      const session = await createPortalSession();
      if (!isHttpsUrl(session.url)) {
        throw new Error('The billing portal returned a URL that is not HTTPS.');
      }
      window.location.assign(session.url);
    } catch (error) {
      managing = false;
      actionFailure =
        error instanceof WayTogetherError && error.status === 404 ? t('billing.noBillingAccount') : describeError(error);
    }
  }

  onMount(() => {
    void load();
  });
</script>

<PageHeader title={t('billing.title')} description={t('billing.intro')} />

{#if failure}
  <Notice tone="error" message={failure} onDismiss={() => (failure = null)} />
{/if}

{#if !loaded}
  <Spinner />
{:else if subscription}
  <Section title={t('billing.current')}>
    <dl class="facts">
      <div>
        <dt>{t('billing.tier.label')}</dt>
        <dd>{t(`billing.tier.${subscription.planTier}`)}</dd>
      </div>
      <div>
        <dt>{t('billing.status.label')}</dt>
        <dd>{statusLabel(subscription.status)}</dd>
      </div>
      {#if subscription.currentPeriodEnd}
        <div>
          <dt>{t('billing.periodEnd')}</dt>
          <dd>{formatDate(subscription.currentPeriodEnd)}</dd>
        </div>
      {/if}
      <div>
        <dt>{t('billing.cancelAtPeriodEnd')}</dt>
        <dd>{subscription.cancelAtPeriodEnd ? t('common.yes') : t('common.no')}</dd>
      </div>
    </dl>

    {#if subscription.planTier === 'free'}
      <p class="hint">{t('billing.price', { amount: priceLabel() })}</p>
      <a class="link-button" href="#/billing/checkout">{t('billing.upgrade')}</a>
    {/if}
    {#if subscription.status !== null}
      <div class="actions">
        <Button variant="secondary" loading={managing} onclick={openPortal}>{t('billing.manage')}</Button>
      </div>
    {/if}
    {#if actionFailure}
      <div class="action-notice">
        <Notice tone="error" message={actionFailure} onDismiss={() => (actionFailure = null)} />
      </div>
    {/if}
  </Section>
{/if}

<Section title={t('billing.limits')} description={t('billing.limitsIntro')}>
  <div class="plans">
    {#each PLAN_TIERS as tier (tier)}
      <section class="plan" aria-labelledby="plan-{tier}">
        <h3 id="plan-{tier}">{t(`billing.tier.${tier}`)}</h3>
        <dl class="limits">
          {#each limitRows(tier) as row (row.label)}
            <div>
              <dt>{t(row.label)}</dt>
              <dd>{row.value}</dd>
            </div>
          {/each}
        </dl>
      </section>
    {/each}
  </div>
</Section>

<style>
  .facts,
  .limits {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr));
    gap: var(--space-3) var(--space-6);
    margin: 0 0 var(--space-4);
  }

  .facts div,
  .limits div {
    min-width: 0;
  }

  dt {
    color: var(--ink-muted);
    font-size: var(--font-size-small);
  }

  dd {
    margin: 0;
    font-weight: 600;
    overflow-wrap: anywhere;
  }

  .plans {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(18rem, 1fr));
    gap: var(--space-4);
  }

  .plan {
    padding: var(--space-4);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--paper);
  }

  .plan h3 {
    margin-bottom: var(--space-3);
  }

  .limits {
    grid-template-columns: 1fr;
    gap: var(--space-2);
    margin: 0;
  }

  .hint {
    margin: 0 0 var(--space-2);
    color: var(--ink-muted);
    font-size: var(--font-size-small);
  }

  .actions {
    margin-top: var(--space-3);
  }

  .action-notice {
    margin-top: var(--space-3);
  }
</style>
