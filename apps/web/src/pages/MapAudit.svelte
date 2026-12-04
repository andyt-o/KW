<!-- Activity log page (#/maps/:mapId/audit): cursor-paged audit entries for a map. Requires canViewAuditLog, and the log is not requested without it. Calls getMap, listAuditLog. -->
<script lang="ts">
  import { api } from '../lib/api/client';
  import type { AuditEntry, MapModel } from '../lib/api/generated';
  import { t } from '../lib/i18n';
  import { canDo } from '../lib/maps/permissions';
  import MapSectionNav from '../lib/shell/MapSectionNav.svelte';
  import { session } from '../lib/session/session.svelte';
  import { describeError } from '../lib/ui/errors';
  import { formatDate } from '../lib/ui/format';
  import Notice from '../lib/ui/Notice.svelte';

  interface Props {
    params: Record<string, string>;
  }

  const { params }: Props = $props();

  let map = $state<MapModel | null>(null);
  let entries = $state<AuditEntry[]>([]);
  let nextCursor = $state<string | null>(null);
  let failure = $state<string | null>(null);
  let loaded = $state(false);

  const allowed = $derived(map !== null && canDo(map, session.me, 'canViewAuditLog'));

  $effect(() => {
    const mapId = params.mapId;
    failure = null;
    loaded = false;
    api
      .call('getMap', { params: { mapId } })
      .then(async (loadedMap) => {
        map = loadedMap;
        if (canDo(loadedMap, session.me, 'canViewAuditLog')) {
          const page = await api.call('listAuditLog', { params: { mapId } });
          entries = page.items;
          nextCursor = page.nextCursor;
        }
        loaded = true;
      })
      .catch((error: unknown) => {
        failure = describeError(error);
      });
  });

  async function loadMore(): Promise<void> {
    if (nextCursor === null) {
      return;
    }
    failure = null;
    try {
      const page = await api.call('listAuditLog', { params: { mapId: params.mapId }, query: { cursor: nextCursor } });
      entries = [...entries, ...page.items];
      nextCursor = page.nextCursor;
    } catch (error) {
      failure = describeError(error);
    }
  }
</script>

<section aria-labelledby="audit-title">
  <h1 id="audit-title">{t('audit.title')}</h1>
  <p>{t('audit.intro')}</p>
  <MapSectionNav mapId={params.mapId} current="audit" />

  {#if failure}
    <Notice tone="error" message={failure} onDismiss={() => (failure = null)} />
  {/if}
  {#if loaded && !allowed}
    <Notice tone="info" message={t('audit.notAllowed')} />
  {:else if loaded && entries.length === 0}
    <p>{t('audit.empty')}</p>
  {:else if loaded}
    <ol class="audit-list" aria-label={t('audit.listLabel')}>
      {#each entries as entry (entry.id)}
        <li>
          <code>{entry.action}</code>
          <span class="meta">
            <time datetime={entry.createdAt}>{formatDate(entry.createdAt)}</time>
            · {t('audit.actor', { name: entry.actorLabel ?? t('audit.unknownActor') })}
          </span>
        </li>
      {/each}
    </ol>
    {#if nextCursor}
      <button type="button" class="button button-quiet" onclick={loadMore}>{t('common.loadMore')}</button>
    {/if}
  {/if}
</section>

<style>
  .audit-list {
    display: grid;
    gap: var(--space-3);
    padding-left: var(--space-4);
  }

  .meta {
    display: block;
    color: var(--ink-muted);
    font-size: var(--font-size-small);
  }
</style>
