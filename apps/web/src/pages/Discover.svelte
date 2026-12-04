<!-- Discover page (#/discover): showcased public maps. Signed-out visitors can open it. Calls discoverMaps. -->
<script lang="ts">
  import { api } from '../lib/api/client';
  import type { MapModel } from '../lib/api/generated';
  import { t } from '../lib/i18n';
  import Badge from '../lib/ui/Badge.svelte';
  import Card from '../lib/ui/Card.svelte';
  import { describeError } from '../lib/ui/errors';
  import EmptyState from '../lib/ui/EmptyState.svelte';
  import List from '../lib/ui/List.svelte';
  import ListItem from '../lib/ui/ListItem.svelte';
  import Notice from '../lib/ui/Notice.svelte';
  import PageHeader from '../lib/ui/PageHeader.svelte';

  let maps = $state<MapModel[]>([]);
  let loaded = $state(false);
  let failure = $state<string | null>(null);

  $effect(() => {
    api
      .call('discoverMaps', { query: { showcased: true } })
      .then((page) => {
        maps = page.items;
      })
      .catch((error: unknown) => {
        failure = describeError(error);
      })
      .finally(() => {
        loaded = true;
      });
  });
</script>

<PageHeader title={t('discover.title')} description={t('discover.intro')} />

{#if failure}
  <Notice tone="error" message={failure} onDismiss={() => (failure = null)} />
{/if}

{#if loaded && maps.length === 0 && !failure}
  <EmptyState message={t('discover.empty')} sticker="compass" />
{/if}

{#if maps.length > 0}
  <Card>
    <List label={t('discover.listLabel')}>
      {#each maps as map (map.id)}
        <ListItem>
          <span class="name">
            <a href="#/maps/{map.id}">{map.name}</a>
            <Badge tone="primary">{t('discover.showcased')}</Badge>
          </span>
          <a class="link-button link-button-quiet" href="#/maps/{map.id}">{t('discover.open')}</a>
        </ListItem>
      {/each}
    </List>
  </Card>
{/if}

<style>
  .name {
    display: inline-flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
  }
</style>
