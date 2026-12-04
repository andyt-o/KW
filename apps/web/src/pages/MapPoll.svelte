<!-- Poll detail page (#/maps/:mapId/polls/:pollId): vote, remove my vote, view tallies, and pick a tiebreak winner. Calls getMap, getPoll, setMyVote, deleteMyVote, createTiebreak.-->
<script lang="ts">
  import { api } from '../lib/api/client';
  import type { CreateTiebreakRequest, MapModel, Poll, TiebreakResult } from '../lib/api/generated';
  import { t } from '../lib/i18n';
  import { canDo } from '../lib/maps/permissions';
  import MapSectionNav from '../lib/shell/MapSectionNav.svelte';
  import { session } from '../lib/session/session.svelte';
  import Button from '../lib/ui/Button.svelte';
  import { describeError } from '../lib/ui/errors';
  import { formatDate } from '../lib/ui/format';
  import Notice from '../lib/ui/Notice.svelte';
  import Select from '../lib/ui/Select.svelte';

  interface Props {
    params: Record<string, string>;
  }

  const { params }: Props = $props();

  let map = $state<MapModel | null>(null);
  let poll = $state<Poll | null>(null);
  let selectedOptionId = $state('');
  let tiebreakMethod = $state<CreateTiebreakRequest['method']>('coin');

  function toTiebreakMethod(value: string): CreateTiebreakRequest['method'] {
    if (value === 'dice' || value === 'random_pick') {
      return value;
    }
    return 'coin';
  }
  let tiebreakResult = $state<TiebreakResult | null>(null);
  let failure = $state<string | null>(null);
  let notice = $state<string | null>(null);
  let busy = $state(false);

  const canModerate = $derived(map !== null && canDo(map, session.me, 'canModerate'));
  const totalVotes = $derived(poll ? poll.options.reduce((sum, option) => sum + option.voteCount, 0) : 0);

  $effect(() => {
    const mapId = params.mapId;
    const pollId = params.pollId;
    failure = null;
    Promise.all([api.call('getMap', { params: { mapId } }), api.call('getPoll', { params: { pollId } })])
      .then(([loadedMap, loadedPoll]) => {
        map = loadedMap;
        applyPoll(loadedPoll);
      })
      .catch((error: unknown) => {
        failure = describeError(error);
      });
  });

  function applyPoll(next: Poll): void {
    poll = next;
    selectedOptionId = next.myOptionId ?? '';
  }

  function isOptionLocked(optionRoleIds: string[], allowGuests: boolean): boolean {
    if (session.me?.isGuest && !allowGuests) {
      return true;
    }
    if (optionRoleIds.length === 0 || map === null || session.me === null) {
      return false;
    }
    if (map.ownerUserId === session.me.id) {
      return false;
    }
    return map.role === null || !optionRoleIds.includes(map.role.id);
  }

  function percent(count: number): number {
    return totalVotes === 0 ? 0 : Math.round((count / totalVotes) * 100);
  }

  async function vote(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (poll === null || selectedOptionId === '') {
      return;
    }
    failure = null;
    notice = null;
    busy = true;
    try {
      applyPoll(await api.call('setMyVote', { params: { pollId: poll.id }, body: { optionId: selectedOptionId } }));
      notice = t('poll.voteSaved');
    } catch (error) {
      failure = describeError(error);
    } finally {
      busy = false;
    }
  }

  async function removeVote(): Promise<void> {
    if (poll === null) {
      return;
    }
    failure = null;
    notice = null;
    try {
      await api.call('deleteMyVote', { params: { pollId: poll.id } });
      applyPoll(await api.call('getPoll', { params: { pollId: poll.id } }));
      notice = t('poll.voteRemoved');
    } catch (error) {
      failure = describeError(error);
    }
  }

  async function runTiebreak(): Promise<void> {
    if (poll === null) {
      return;
    }
    failure = null;
    notice = null;
    try {
      tiebreakResult = await api.call('createTiebreak', {
        params: { pollId: poll.id },
        body: { method: tiebreakMethod },
      });
      notice = t('poll.tiebreakDone');
    } catch (error) {
      failure = describeError(error);
    }
  }
</script>

<section aria-labelledby="poll-title">
  <h1 id="poll-title">{poll?.question ?? t('poll.loading')}</h1>
  <MapSectionNav mapId={params.mapId} current="polls" {map} />
  <p><a href={`#/maps/${encodeURIComponent(params.mapId)}/polls`}>{t('poll.backToPolls')}</a></p>

  {#if failure}
    <Notice tone="error" message={failure} onDismiss={() => (failure = null)} />
  {/if}
  {#if notice}
    <Notice tone="success" message={notice} onDismiss={() => (notice = null)} />
  {/if}

  {#if poll}
    <p class="meta">
      {poll.isClosed ? t('polls.closed') : t('polls.open')}
      {#if poll.closesAt}· {t('polls.closesOn', { date: formatDate(poll.closesAt) })}{/if}
    </p>

    <form class="panel" onsubmit={vote} aria-labelledby="poll-vote-title">
      <h2 id="poll-vote-title">{t('poll.voteTitle')}</h2>
      <fieldset class="options">
        <legend class="visually-hidden">{t('poll.voteTitle')}</legend>
        {#each poll.options as option (option.id)}
          {@const locked = isOptionLocked(option.roleIds, option.allowGuests)}
          <div class="option">
            <label>
              <input
                type="radio"
                name="poll-option"
                value={option.id}
                bind:group={selectedOptionId}
                disabled={poll.isClosed || locked}
              />
              {option.label}
            </label>
            {#if locked}
              <p class="meta">{t('poll.lockedForYou')}</p>
            {/if}
            <div class="tally" role="img" aria-label={t('poll.tallyLabel', { label: option.label, count: option.voteCount, percent: percent(option.voteCount) })}>
              <span class="tally-fill" style={`width: ${percent(option.voteCount)}%`}></span>
            </div>
            <p class="meta">{t('poll.votes', { count: option.voteCount, percent: percent(option.voteCount) })}</p>
          </div>
        {/each}
      </fieldset>
      <div class="actions">
        <button type="submit" class="button" disabled={busy || poll.isClosed || selectedOptionId === ''}>
          {t('poll.voteSubmit')}
        </button>
        {#if poll.myOptionId}
          <button type="button" class="button button-quiet" disabled={poll.isClosed} onclick={removeVote}>
            {t('poll.removeVote')}
          </button>
        {/if}
      </div>
    </form>

    {#if poll.latestTiebreak}
      <p>{t('poll.latestTiebreak', { method: t(`poll.method.${poll.latestTiebreak.method}`) })}</p>
    {/if}

    {#if canModerate}
      <section class="panel" aria-labelledby="poll-tiebreak-title">
        <h2 id="poll-tiebreak-title">{t('poll.tiebreakTitle')}</h2>
        <Select
          id="poll-tiebreak-method"
          label={t('poll.tiebreakMethod')}
          value={tiebreakMethod}
          options={[
            { value: 'coin', label: t('poll.method.coin') },
            { value: 'dice', label: t('poll.method.dice') },
            { value: 'random_pick', label: t('poll.method.random_pick') },
          ]}
          onchange={(next) => (tiebreakMethod = toTiebreakMethod(next))}
        />
        <Button onclick={runTiebreak}>{t('poll.tiebreakRun')}</Button>
        {#if tiebreakResult}
          <p>{t('poll.tiebreakResult', { option: poll.options.find((option) => option.id === tiebreakResult?.resultOptionId)?.label ?? '' })}</p>
        {/if}
      </section>
    {/if}
  {:else if !failure}
    <p>{t('poll.loading')}</p>
  {/if}
</section>

<style>
  .panel {
    border: 1px solid var(--line-strong);
    border-radius: var(--radius);
    background: var(--surface);
    padding: var(--space-4);
    margin-bottom: var(--space-6);
    display: grid;
    gap: var(--space-3);
    max-width: 40rem;
  }

  .options {
    border: 0;
    padding: 0;
    margin: 0;
    display: grid;
    gap: var(--space-4);
  }

  .option label {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    min-height: 44px;
  }

  .tally {
    height: 8px;
    border-radius: 999px;
    background: var(--paper);
    border: 1px solid var(--line-strong);
    overflow: hidden;
  }

  .tally-fill {
    display: block;
    height: 100%;
    background: var(--secondary);
  }

  .actions {
    display: flex;
    gap: var(--space-3);
    flex-wrap: wrap;
  }

  .meta {
    color: var(--ink-muted);
    font-size: var(--font-size-small);
    margin: 0;
  }
</style>
