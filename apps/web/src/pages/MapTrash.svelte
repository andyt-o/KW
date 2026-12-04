<!-- Trash page (#/maps/:mapId/trash): list trashed items, restore items the caller may restore (24.24.7), delete one or empty all after confirmation for moderators. Calls getMap, listTrash, restoreTrashItem, deleteTrashItem, emptyTrash. -->
<script lang="ts">
  import RotateCcw from 'lucide-svelte/icons/rotate-ccw';
  import Trash2 from 'lucide-svelte/icons/trash-2';
  import { api, WayTogetherError } from '../lib/api/client';
  import type { MapModel, TrashItem } from '../lib/api/generated';
  import { isMessageKey, t } from '../lib/i18n';
  import { canDo, type PermissionFlag } from '../lib/maps/permissions';
  import MapSectionNav from '../lib/shell/MapSectionNav.svelte';
  import { session } from '../lib/session/session.svelte';
  import Badge from '../lib/ui/Badge.svelte';
  import Button from '../lib/ui/Button.svelte';
  import ConfirmDialog from '../lib/ui/ConfirmDialog.svelte';
  import EmptyState from '../lib/ui/EmptyState.svelte';
  import { describeError } from '../lib/ui/errors';
  import { formatBytes, formatDate } from '../lib/ui/format';
  import IconButton from '../lib/ui/IconButton.svelte';
  import Notice from '../lib/ui/Notice.svelte';
  import PageHeader from '../lib/ui/PageHeader.svelte';
  import Section from '../lib/ui/Section.svelte';

  interface Props {
    params: Record<string, string>;
  }

  const { params }: Props = $props();

  const NOT_FOUND_STATUS = 404;

  let map = $state<MapModel | null>(null);
  let items = $state<TrashItem[]>([]);
  let nextCursor = $state<string | null>(null);
  let failure = $state<string | null>(null);
  let status = $state<string | null>(null);
  let deleteTarget = $state<TrashItem | null>(null);
  let deleteOpen = $state(false);
  let emptyOpen = $state(false);

  const canModerate = $derived(map !== null && canDo(map, session.me, 'canModerate'));

  $effect(() => {
    const mapId = params.mapId;
    failure = null;
    Promise.all([api.call('getMap', { params: { mapId } }), api.call('listTrash', { params: { mapId } })])
      .then(([loadedMap, page]) => {
        map = loadedMap;
        items = page.items;
        nextCursor = page.nextCursor;
      })
      .catch((error: unknown) => {
        failure = describeError(error);
      });
  });

  function can(flag: PermissionFlag): boolean {
    return map !== null && canDo(map, session.me, flag);
  }

  function canRestore(item: TrashItem): boolean {
    switch (item.itemType) {
      case 'stop':
        return can('canEditStops');
      case 'route_option':
        return can('canEditRoutes');
      case 'upload':
        return can('canEditMedia');
      case 'chat_message':
        return canModerate || can('canChat');
      case 'comment':
        return canModerate || session.signedIn;
      default:
        return false;
    }
  }

  function typeLabel(itemType: string): string {
    const key = `trash.type.${itemType}`;
    return isMessageKey(key) ? t(key) : itemType;
  }

  async function loadMore(): Promise<void> {
    if (nextCursor === null) {
      return;
    }
    failure = null;
    try {
      const page = await api.call('listTrash', { params: { mapId: params.mapId }, query: { cursor: nextCursor } });
      items = [...items, ...page.items];
      nextCursor = page.nextCursor;
    } catch (error) {
      failure = describeError(error);
    }
  }

  async function restoreItem(item: TrashItem): Promise<void> {
    failure = null;
    status = null;
    try {
      const restored = await api.call('restoreTrashItem', { params: { mapId: params.mapId, trashItemId: item.id } });
      items = items.filter((candidate) => candidate.id !== item.id);
      status = t('trash.restored', { type: typeLabel(restored.itemType) });
    } catch (error) {
      if (error instanceof WayTogetherError && error.status === NOT_FOUND_STATUS) {
        items = items.filter((candidate) => candidate.id !== item.id);
        failure = t('trash.gone');
      } else {
        failure = describeError(error);
      }
    }
  }

  async function deleteItem(item: TrashItem): Promise<void> {
    failure = null;
    status = null;
    try {
      await api.call('deleteTrashItem', { params: { mapId: params.mapId, trashItemId: item.id } });
      items = items.filter((candidate) => candidate.id !== item.id);
      status = t('trash.deleted');
    } catch (error) {
      failure = describeError(error);
    }
  }

  async function emptyAll(): Promise<void> {
    failure = null;
    status = null;
    try {
      await api.call('emptyTrash', { params: { mapId: params.mapId } });
      items = [];
      nextCursor = null;
      status = t('trash.emptied');
    } catch (error) {
      failure = describeError(error);
    }
  }
</script>

<PageHeader title={t('trash.title')} description={t('trash.intro')} />
{#if map}
  <MapSectionNav mapId={params.mapId} current="trash" {map} />
{/if}

{#if failure}
  <Notice tone="error" message={failure} onDismiss={() => (failure = null)} />
{/if}
{#if status}
  <Notice tone="success" message={status} onDismiss={() => (status = null)} />
{/if}
{#if map && !canModerate}
  <Notice tone="info" message={t('trash.noAccess')} />
{/if}

<Section title={t('trash.listLabel')}>
  {#if items.length === 0}
    <EmptyState message={t('trash.empty')} icon={Trash2} />
  {:else}
    <ul class="trash-list">
      {#each items as item (item.id)}
        <li class="trash-item">
          <div class="details">
            <Badge>{typeLabel(item.itemType)}</Badge>
            <p class="meta">
              {t('trash.trashedAt', { date: formatDate(item.trashedAt) })}
              · {t('trash.purgeAt', { date: formatDate(item.purgeAt) })}
              · {t('trash.size', { size: formatBytes(item.sizeBytes) })}
            </p>
          </div>
          <div class="actions">
            {#if canRestore(item)}
              <Button variant="quiet" icon={RotateCcw} onclick={() => restoreItem(item)}>
                {t('trash.restore')}
              </Button>
            {/if}
            {#if canModerate}
              <IconButton
                label={t('trash.delete')}
                icon={Trash2}
                danger
                onclick={() => {
                  deleteTarget = item;
                  deleteOpen = true;
                }}
              />
            {/if}
          </div>
        </li>
      {/each}
    </ul>
    {#if nextCursor}
      <Button variant="quiet" onclick={loadMore}>
        {t('common.loadMore')}
      </Button>
    {/if}
  {/if}

  {#if canModerate && items.length > 0}
    <div class="empty-all">
      <Button variant="danger" icon={Trash2} onclick={() => (emptyOpen = true)}>
        {t('trash.emptyAll')}
      </Button>
    </div>
  {/if}
</Section>

<ConfirmDialog
  bind:open={deleteOpen}
  title={t('trash.delete')}
  message={t('trash.deleteConfirm')}
  confirmLabel={t('trash.delete')}
  danger
  onConfirm={() => {
    if (deleteTarget) {
      void deleteItem(deleteTarget);
    }
  }}
/>

<ConfirmDialog
  bind:open={emptyOpen}
  title={t('trash.emptyAll')}
  message={t('trash.emptyConfirm')}
  confirmLabel={t('trash.emptyAll')}
  danger
  onConfirm={() => void emptyAll()}
/>

<style>
  .trash-list {
    display: grid;
    gap: var(--space-3);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .trash-item {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-3) var(--space-4);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius);
    background: var(--paper);
  }

  .details {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--space-1);
    min-width: 0;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }

  .meta {
    margin: 0;
    color: var(--ink-muted);
    font-size: var(--font-size-small);
  }

  .empty-all {
    margin-top: var(--space-6);
  }
</style>
