<!-- Chat page (#/maps/:mapId/chat): read, post, pin, unpin, and delete messages. New messages are polled with the after cursor every 4 seconds while the page is visible. Calls getMap, listChatMessages, postChatMessage, deleteChatMessage, pinChatMessage, unpinChatMessage. -->
<script lang="ts">
  import Pin from 'lucide-svelte/icons/pin';
  import PinOff from 'lucide-svelte/icons/pin-off';
  import Send from 'lucide-svelte/icons/send';
  import Trash2 from 'lucide-svelte/icons/trash-2';
  import { SvelteMap } from 'svelte/reactivity';
  import { api } from '../lib/api/client';
  import type { ChatMessage, MapModel } from '../lib/api/generated';
  import { t } from '../lib/i18n';
  import { canDo } from '../lib/maps/permissions';
  import MapSectionNav from '../lib/shell/MapSectionNav.svelte';
  import { session } from '../lib/session/session.svelte';
  import { describeError } from '../lib/ui/errors';
  import { formatDate } from '../lib/ui/format';
  import Button from '../lib/ui/Button.svelte';
  import ConfirmDialog from '../lib/ui/ConfirmDialog.svelte';
  import IconButton from '../lib/ui/IconButton.svelte';
  import Notice from '../lib/ui/Notice.svelte';
  import TextArea from '../lib/ui/TextArea.svelte';
  import { startVisiblePolling } from '../lib/ui/visiblePoll';

  interface Props {
    params: Record<string, string>;
  }

  const POLL_INTERVAL_MS = 4000;
  const PAGE_SIZE = 50;
  const MAX_MESSAGE_LENGTH = 2000;

  const { params }: Props = $props();

  let map = $state<MapModel | null>(null);
  let pendingDelete = $state<ChatMessage | null>(null);
  let confirmOpen = $state(false);
  let messages = $state<ChatMessage[]>([]);
  let olderCursor = $state<string | null>(null);
  let newestCursor = $state<string | null>(null);
  let draft = $state('');
  let failure = $state<string | null>(null);
  let busy = $state(false);

  const canModerate = $derived(map !== null && canDo(map, session.me, 'canModerate'));
  const canChat = $derived(map !== null && canDo(map, session.me, 'canChat'));
  const pinned = $derived(messages.filter((message) => message.pinned));

  function byCreatedAt(a: ChatMessage, b: ChatMessage): number {
    const diff = Date.parse(a.createdAt) - Date.parse(b.createdAt);
    return Number.isNaN(diff) || diff === 0 ? a.id.localeCompare(b.id) : diff;
  }

  function merge(incoming: ChatMessage[]): void {
    const byId = new SvelteMap(messages.map((message) => [message.id, message]));
    for (const message of incoming) {
      byId.set(message.id, message);
    }
    messages = [...byId.values()].sort(byCreatedAt);
  }

  function canDelete(message: ChatMessage): boolean {
    const own = session.me !== null && message.sender?.userId === session.me.id;
    return canModerate || (canChat && own);
  }

  $effect(() => {
    const mapId = params.mapId;
    failure = null;
    messages = [];
    const load = Promise.all([
      api.call('getMap', { params: { mapId } }),
      api.call('listChatMessages', { params: { mapId }, query: { limit: PAGE_SIZE } }),
    ]);
    load
      .then(([loadedMap, page]) => {
        map = loadedMap;
        merge(page.items);
        olderCursor = page.olderCursor;
        newestCursor = page.newestCursor;
      })
      .catch((error: unknown) => {
        failure = describeError(error);
      });

    return startVisiblePolling({
      intervalMs: POLL_INTERVAL_MS,
      task: async () => {
        const page = await api.call('listChatMessages', {
          params: { mapId },
          query: { after: newestCursor ?? undefined, limit: PAGE_SIZE },
        });
        merge(page.items);
        if (page.newestCursor !== null) {
          newestCursor = page.newestCursor;
        }
      },
      onError: (error: unknown) => {
        failure = describeError(error);
      },
    });
  });

  async function loadEarlier(): Promise<void> {
    if (olderCursor === null) {
      return;
    }
    failure = null;
    try {
      const page = await api.call('listChatMessages', {
        params: { mapId: params.mapId },
        query: { before: olderCursor, limit: PAGE_SIZE },
      });
      merge(page.items);
      olderCursor = page.olderCursor;
    } catch (error) {
      failure = describeError(error);
    }
  }

  async function send(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const body = draft.trim();
    if (body === '') {
      return;
    }
    failure = null;
    busy = true;
    try {
      merge([await api.call('postChatMessage', { params: { mapId: params.mapId }, body: { body } })]);
      draft = '';
    } catch (error) {
      failure = describeError(error);
    } finally {
      busy = false;
    }
  }

  async function togglePin(message: ChatMessage): Promise<void> {
    failure = null;
    try {
      const target = { mapId: params.mapId, messageId: message.id };
      const updated = message.pinned
        ? await api.call('unpinChatMessage', { params: target })
        : await api.call('pinChatMessage', { params: target });
      merge([updated]);
    } catch (error) {
      failure = describeError(error);
    }
  }

  function remove(message: ChatMessage): void {
    pendingDelete = message;
    confirmOpen = true;
  }

  async function performDelete(): Promise<void> {
    const message = pendingDelete;
    pendingDelete = null;
    if (!message) {
      return;
    }
    failure = null;
    try {
      await api.call('deleteChatMessage', { params: { mapId: params.mapId, messageId: message.id } });
      messages = messages.filter((candidate) => candidate.id !== message.id);
    } catch (error) {
      failure = describeError(error);
    }
  }
</script>

<section aria-labelledby="chat-title">
  <h1 id="chat-title">{t('chat.title')}</h1>
  <p>{t('chat.intro')}</p>
  <MapSectionNav mapId={params.mapId} current="chat" {map} />

  {#if failure}
    <Notice tone="error" message={failure} onDismiss={() => (failure = null)} />
  {/if}
  {#if pinned.length > 0}
    <section class="pinned" aria-labelledby="chat-pinned-title">
      <h2 id="chat-pinned-title"><Pin size={20} strokeWidth={2} />{t('chat.pinnedTitle')}</h2>
      <ul class="messages">
        {#each pinned as message (message.id)}
          <li class="message">
            <p class="author">{message.sender?.label ?? t('chat.unknownSender')}</p>
            <p>{message.body}</p>
          </li>
        {/each}
      </ul>
    </section>
  {/if}

  {#if olderCursor}
    <Button variant="quiet" onclick={loadEarlier}>{t('chat.loadEarlier')}</Button>
  {/if}

  {#if messages.length === 0}
    <p>{t('chat.empty')}</p>
  {:else}
    <ol class="messages" aria-label={t('chat.messagesLabel')}>
      {#each messages as message (message.id)}
        <li class="message" class:is-pinned={message.pinned}>
          <header>
            <strong>{message.sender?.label ?? t('chat.unknownSender')}</strong>
            <time datetime={message.createdAt}>{formatDate(message.createdAt)}</time>
          </header>
          <p>{message.body}</p>
          <div class="message-actions">
            {#if canChat}
              <IconButton
                label={message.pinned ? t('chat.unpin') : t('chat.pin')}
                icon={message.pinned ? PinOff : Pin}
                pressed={message.pinned}
                onclick={() => togglePin(message)}
              />
            {/if}
            {#if canDelete(message)}
              <IconButton label={t('chat.delete')} icon={Trash2} danger onclick={() => remove(message)} />
            {/if}
          </div>
        </li>
      {/each}
    </ol>
  {/if}

  {#if canChat}
    <form class="composer" onsubmit={send} aria-labelledby="chat-composer-title">
      <h2 id="chat-composer-title">{t('chat.composerTitle')}</h2>
      <TextArea
        id="chat-message"
        label={t('chat.messageLabel')}
        rows={3}
        maxlength={MAX_MESSAGE_LENGTH}
        required
        bind:value={draft}
      />
      <div>
        <Button type="submit" icon={Send} disabled={busy || draft.trim() === ''}>{t('chat.send')}</Button>
      </div>
    </form>
  {:else if map}
    <p>{t('chat.readOnly')}</p>
  {/if}
</section>

<ConfirmDialog
  bind:open={confirmOpen}
  title={t('chat.delete')}
  message={t('chat.deleteConfirm')}
  confirmLabel={t('chat.delete')}
  danger
  onConfirm={performDelete}
/>

<style>
  .messages {
    list-style: none;
    padding: 0;
    margin: 0 0 var(--space-6);
    display: grid;
    gap: var(--space-3);
  }

  .message {
    border: 1px solid var(--line-strong);
    border-radius: var(--radius);
    background: var(--surface);
    padding: var(--space-3) var(--space-4);
  }

  .message.is-pinned {
    border-color: var(--secondary);
    border-width: 2px;
  }

  .message header {
    display: flex;
    gap: var(--space-3);
    flex-wrap: wrap;
    align-items: baseline;
  }

  .message p {
    margin: var(--space-1) 0;
    white-space: pre-wrap;
  }

  .author {
    font-weight: 600;
  }

  time {
    color: var(--ink-muted);
    font-size: var(--font-size-small);
  }

  .message-actions {
    display: flex;
    gap: var(--space-2);
  }

  .pinned h2 {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    font-size: 1.2rem;
  }

  .composer {
    display: grid;
    gap: var(--space-3);
    max-width: 40rem;
  }
</style>
