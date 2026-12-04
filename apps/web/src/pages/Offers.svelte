<!-- Ownership offers page (#/settings/ownership-offers): offers received for maps, with accept and decline. Calls listMyOwnershipOffers, acceptOwnershipOffer, declineOwnershipOffer. -->
<script lang="ts">
  import { api } from '../lib/api/client';
  import type { OwnershipOffer } from '../lib/api/generated';
  import { t } from '../lib/i18n';
  import { describeError } from '../lib/ui/errors';
  import { formatDate } from '../lib/ui/format';
  import Checkbox from '../lib/ui/Checkbox.svelte';
  import Notice from '../lib/ui/Notice.svelte';

  let offers = $state<OwnershipOffer[]>([]);
  let loaded = $state(false);
  let failure = $state<string | null>(null);
  let deleteMapOnDecline = $state(false);

  async function load(): Promise<void> {
    try {
      const page = await api.call('listMyOwnershipOffers', { query: { limit: 100 } });
      offers = page.items;
    } catch (error) {
      failure = describeError(error);
    } finally {
      loaded = true;
    }
  }

  $effect(() => {
    void load();
  });

  async function accept(offerId: string): Promise<void> {
    failure = null;
    try {
      await api.call('acceptOwnershipOffer', { params: { offerId } });
      await load();
    } catch (error) {
      failure = describeError(error);
    }
  }

  async function decline(offerId: string): Promise<void> {
    failure = null;
    try {
      await api.call('declineOwnershipOffer', { params: { offerId }, body: { deleteMap: deleteMapOnDecline } });
      await load();
    } catch (error) {
      failure = describeError(error);
    }
  }
</script>

<section aria-labelledby="offers-title">
  <h1 id="offers-title">{t('offers.title')}</h1>
  <p>{t('offers.intro')}</p>
  {#if failure}
    <Notice tone="error" message={failure} onDismiss={() => (failure = null)} />
  {/if}

  <Checkbox id="delete-map-on-decline" label={t('offers.deleteMap')} bind:checked={deleteMapOnDecline} />

  {#if loaded && offers.length === 0}
    <p>{t('offers.empty')}</p>
  {/if}
  <ul class="rows">
    {#each offers as offer (offer.id)}
      <li>
        <span>{offer.mapName}</span>
        <span class="meta">{t('offers.position', { position: offer.position })}</span>
        <span class="meta">{t('offers.expires', { date: formatDate(offer.expiresAt) })}</span>
        {#if offer.status === 'pending'}
          <button type="button" class="button" onclick={() => accept(offer.id)}>{t('common.accept')}</button>
          <button type="button" class="button button-quiet" onclick={() => decline(offer.id)}>{t('common.decline')}</button>
        {/if}
      </li>
    {/each}
  </ul>
</section>

<style>
  .rows {
    list-style: none;
    padding: 0;
  }

  .rows li {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
    align-items: center;
    padding: var(--space-2) 0;
    border-bottom: 1px solid var(--line);
  }

  .meta {
    color: var(--ink-muted);
    font-size: var(--font-size-small);
  }
</style>
