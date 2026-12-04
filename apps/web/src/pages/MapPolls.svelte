<!-- Polls page (#/maps/:mapId/polls): list polls and create one with options, per-option guest access, and role restrictions. Calls listPolls, createPoll, listMapRoles. -->
<script lang="ts">
  import Plus from 'lucide-svelte/icons/plus';
  import Vote from 'lucide-svelte/icons/vote';
  import { api } from '../lib/api/client';
  import type { CreatePollRequest, MapRole, Poll } from '../lib/api/generated';
  import { t } from '../lib/i18n';
  import type { MapModel } from '../lib/api/generated';
  import { canDo } from '../lib/maps/permissions';
  import { session } from '../lib/session/session.svelte';
  import MapSectionNav from '../lib/shell/MapSectionNav.svelte';
  import Button from '../lib/ui/Button.svelte';
  import Checkbox from '../lib/ui/Checkbox.svelte';
  import DateTimeField from '../lib/ui/DateTimeField.svelte';
  import { describeError } from '../lib/ui/errors';
  import { formatDate } from '../lib/ui/format';
  import IconButton from '../lib/ui/IconButton.svelte';
  import Notice from '../lib/ui/Notice.svelte';
  import Trash2 from 'lucide-svelte/icons/trash-2';

  interface Props {
    params: Record<string, string>;
  }

  interface OptionDraft {
    key: number;
    label: string;
    allowGuests: boolean;
    roleIds: string[];
  }

  const { params }: Props = $props();

  let map = $state<MapModel | null>(null);
  let polls = $state<Poll[]>([]);
  let nextCursor = $state<string | null>(null);
  let roles = $state<MapRole[]>([]);
  let failure = $state<string | null>(null);
  let notice = $state<string | null>(null);
  let busy = $state(false);

  let question = $state('');
  let closesAt = $state<string | null>(null);
  let drafts = $state<OptionDraft[]>([
    { key: 1, label: '', allowGuests: true, roleIds: [] },
    { key: 2, label: '', allowGuests: true, roleIds: [] },
  ]);
  let nextKey = 3;

  const MIN_OPTIONS = 2;
  const MAX_OPTIONS = 10;

  const canCreate = $derived(map !== null && canDo(map, session.me, 'canPropose'));

  $effect(() => {
    const mapId = params.mapId;
    failure = null;
    Promise.all([
      api.call('getMap', { params: { mapId } }),
      api.call('listPolls', { params: { mapId } }),
      api.call('listMapRoles', { params: { mapId } }),
    ])
      .then(([loadedMap, pollPage, rolePage]) => {
        map = loadedMap;
        polls = pollPage.items;
        nextCursor = pollPage.nextCursor;
        roles = rolePage.items;
      })
      .catch((error: unknown) => {
        failure = describeError(error);
      });
  });

  async function loadMore(): Promise<void> {
    failure = null;
    try {
      const page = await api.call('listPolls', { params: { mapId: params.mapId }, query: { cursor: nextCursor ?? undefined } });
      polls = [...polls, ...page.items];
      nextCursor = page.nextCursor;
    } catch (error) {
      failure = describeError(error);
    }
  }

  function addOption(): void {
    if (drafts.length < MAX_OPTIONS) {
      drafts = [...drafts, { key: nextKey, label: '', allowGuests: true, roleIds: [] }];
      nextKey += 1;
    }
  }

  function removeOption(key: number): void {
    if (drafts.length > MIN_OPTIONS) {
      drafts = drafts.filter((draft) => draft.key !== key);
    }
  }

  function toggleRole(draft: OptionDraft, roleId: string, checked: boolean): void {
    draft.roleIds = checked ? [...draft.roleIds, roleId] : draft.roleIds.filter((id) => id !== roleId);
  }

  async function createPoll(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    failure = null;
    notice = null;
    const options = drafts.map((draft) => ({ label: draft.label.trim(), allowGuests: draft.allowGuests, roleIds: draft.roleIds }));
    if (options.some((option) => option.label === '')) {
      failure = t('polls.optionRequired');
      return;
    }
    const body: CreatePollRequest = {
      question: question.trim(),
      closesAt,
      options,
    };
    busy = true;
    try {
      const created = await api.call('createPoll', { params: { mapId: params.mapId }, body });
      polls = [created, ...polls];
      question = '';
      closesAt = null;
      drafts = [
        { key: nextKey, label: '', allowGuests: true, roleIds: [] },
        { key: nextKey + 1, label: '', allowGuests: true, roleIds: [] },
      ];
      nextKey += 2;
      notice = t('polls.created');
    } catch (error) {
      failure = describeError(error);
    } finally {
      busy = false;
    }
  }
</script>

<section aria-labelledby="polls-title">
  <h1 id="polls-title">{t('polls.title')}</h1>
  <p>{t('polls.intro')}</p>
  <MapSectionNav mapId={params.mapId} current="polls" {map} />

  {#if failure}
    <Notice tone="error" message={failure} onDismiss={() => (failure = null)} />
  {/if}
  {#if notice}
    <Notice tone="success" message={notice} onDismiss={() => (notice = null)} />
  {/if}

  {#if canCreate}
  <form class="panel stack" onsubmit={createPoll} aria-labelledby="poll-create-title">
    <h2 id="poll-create-title">{t('polls.createTitle')}</h2>
    <label>
      {t('polls.question')}
      <input type="text" required maxlength="300" bind:value={question} />
    </label>
    <DateTimeField id="poll-closes-at" label={t('polls.closesAt')} bind:value={closesAt} />

    <fieldset class="option-set">
      <legend>{t('polls.options')}</legend>
      {#each drafts as draft, index (draft.key)}
        <div class="option-draft">
          <label>
            {t('polls.optionLabel', { number: index + 1 })}
            <input type="text" required maxlength="200" bind:value={draft.label} />
          </label>
          <Checkbox id={`poll-guests-${draft.key}`} label={t('polls.allowGuests')} bind:checked={draft.allowGuests} />
          <fieldset class="role-set">
            <legend>{t('polls.roleRestriction')}</legend>
            {#if roles.length === 0}
              <p class="meta">{t('polls.noRoles')}</p>
            {:else}
              {#each roles as role (role.id)}
                <Checkbox
                  id={`poll-role-${draft.key}-${role.id}`}
                  label={role.name}
                  checked={draft.roleIds.includes(role.id)}
                  onchange={(checked) => toggleRole(draft, role.id, checked)}
                />
              {/each}
            {/if}
          </fieldset>
          <IconButton
            label={t('polls.removeOption', { number: index + 1 })}
            icon={Trash2}
            danger
            disabled={drafts.length <= MIN_OPTIONS}
            onclick={() => removeOption(draft.key)}
          />
        </div>
      {/each}
      <div>
        <button type="button" class="button button-quiet" disabled={drafts.length >= MAX_OPTIONS} onclick={addOption}>
          <Plus size={20} strokeWidth={2} />
          {t('polls.addOption')}
        </button>
      </div>
    </fieldset>

    <div>
      <Button type="submit" disabled={busy}>{t('polls.createSubmit')}</Button>
    </div>
  </form>
  {/if}

  <h2>{t('polls.listTitle')}</h2>
  {#if polls.length === 0}
    <p>{t('polls.empty')}</p>
  {:else}
    <ul class="poll-list">
      {#each polls as poll (poll.id)}
        <li class="poll">
          <Vote size={20} strokeWidth={2} />
          <div>
            <a href={`#/maps/${encodeURIComponent(params.mapId)}/polls/${encodeURIComponent(poll.id)}`}>{poll.question}</a>
            <p class="meta">
              {poll.isClosed ? t('polls.closed') : t('polls.open')}
              {#if poll.closesAt}· {t('polls.closesOn', { date: formatDate(poll.closesAt) })}{/if}
            </p>
          </div>
        </li>
      {/each}
    </ul>
    {#if nextCursor}
      <button type="button" class="button button-quiet" onclick={loadMore}>{t('common.loadMore')}</button>
    {/if}
  {/if}
</section>

<style>
  .panel {
    border: 1px solid var(--line-strong);
    border-radius: var(--radius);
    background: var(--surface);
    padding: var(--space-4);
    margin-bottom: var(--space-6);
  }

  .stack {
    display: grid;
    gap: var(--space-3);
    max-width: 36rem;
  }

  label {
    display: grid;
    gap: var(--space-1);
  }

  input[type='text'] {
    font: inherit;
    min-height: 44px;
    padding: var(--space-2);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--ink);
  }

  .option-set,
  .role-set {
    border: 1px solid var(--line-strong);
    border-radius: var(--radius);
    padding: var(--space-3);
    display: grid;
    gap: var(--space-3);
  }

  .option-draft {
    display: grid;
    gap: var(--space-2);
    justify-items: start;
    padding-bottom: var(--space-3);
    border-bottom: 1px solid var(--line);
  }

  .poll-list {
    list-style: none;
    padding: 0;
    margin: 0 0 var(--space-4);
    display: grid;
    gap: var(--space-3);
  }

  .poll {
    display: flex;
    gap: var(--space-3);
    align-items: flex-start;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius);
    background: var(--surface);
    padding: var(--space-3) var(--space-4);
  }

  .meta {
    color: var(--ink-muted);
    font-size: var(--font-size-small);
    margin: 0;
  }

  .button-quiet {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
  }
</style>
