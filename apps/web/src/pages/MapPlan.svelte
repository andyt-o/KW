<!-- Map plan page (#/maps/:mapId/plan): shared rich-text plan over Yjs, pending proposals, stops grouped by date, and place search to add stops. Calls getMap, listStops, createCollabToken, listProposals, createProposal, acceptProposal, declineProposal, geocode, createPlace, createStop, deleteStop. -->
<script lang="ts">
  import { untrack } from 'svelte';
  import { api } from '../lib/api/client';
  import type { GeocodeCandidate, MapModel, Proposal, Stop } from '../lib/api/generated';
  import { t } from '../lib/i18n';
  import { canDo } from '../lib/maps/permissions';
  import { openPlanDocument, type PlanDocument, type PlanDraft } from '../lib/plan/collab';
  import { groupStops } from '../lib/plan/stops';
  import MapSectionNav from '../lib/shell/MapSectionNav.svelte';
  import { session } from '../lib/session/session.svelte';
  import Button from '../lib/ui/Button.svelte';
  import DateTimeField from '../lib/ui/DateTimeField.svelte';
  import { describeError } from '../lib/ui/errors';
  import { formatDate } from '../lib/ui/format';
  import Notice from '../lib/ui/Notice.svelte';

  interface Props {
    params: Record<string, string>;
  }

  const { params }: Props = $props();

  let map = $state<MapModel | null>(null);
  let stops = $state<Stop[]>([]);
  let proposals = $state<Proposal[]>([]);
  let failure = $state<string | null>(null);
  let notice = $state<string | null>(null);
  let connectionStatus = $state<string>('connecting');
  let planReadOnly = $state(true);
  let editorHost = $state<HTMLElement | null>(null);
  let proposalHost = $state<HTMLElement | null>(null);
  let planDocument = $state.raw<PlanDocument | null>(null);
  let planDraft: PlanDraft | null = null;
  let proposing = $state(false);

  let searchText = $state('');
  let candidates = $state<GeocodeCandidate[]>([]);
  let scheduledAt = $state<string | null>(null);
  let busy = $state(false);

  const canDirectEdit = $derived(map !== null && canDo(map, session.me, 'canEditPlan'));
  const canPropose = $derived(map !== null && canDo(map, session.me, 'canPropose'));
  const canAccept = $derived(map !== null && canDo(map, session.me, 'canAcceptProposals'));
  const canEditStops = $derived(map !== null && canDo(map, session.me, 'canEditStops'));
  const ready = $derived(map !== null);
  const grouped = $derived(groupStops(stops));

  $effect(() => {
    const mapId = params.mapId;
    map = null;
    stops = [];
    proposals = [];
    failure = null;
    void loadMapAndStops(mapId);
  });

  $effect(() => {
    const host = editorHost;
    const mapId = params.mapId;
    if (!host || !ready) {
      return;
    }
    const direct = untrack(() => canDirectEdit);
    const displayName = untrack(() => session.me?.label ?? '');
    let disposed = false;
    let opened: PlanDocument | null = null;
    api
      .call('createCollabToken', { params: { mapId } })
      .then((token) => {
        if (disposed) {
          return;
        }
        const editable = direct && !token.readOnly;
        planReadOnly = !editable;
        opened = openPlanDocument({
          url: token.url,
          token: token.token,
          documentName: token.documentName,
          container: host,
          editable,
          displayName,
          onStatus: (status) => {
            connectionStatus = status;
          },
        });
        planDocument = opened;
      })
      .catch((error: unknown) => {
        failure = describeError(error);
      });
    return () => {
      disposed = true;
      planDocument = null;
      opened?.destroy();
    };
  });

  $effect(() => {
    const host = proposalHost;
    const shared = planDocument;
    if (!host || shared === null) {
      return;
    }
    planDraft = shared.startProposal(host);
    return () => {
      planDraft?.destroy();
      planDraft = null;
    };
  });

  async function loadMapAndStops(mapId: string): Promise<void> {
    try {
      const [loadedMap, page] = await Promise.all([
        api.call('getMap', { params: { mapId } }),
        api.call('listStops', { params: { mapId }, query: { limit: 100 } }),
      ]);
      map = loadedMap;
      stops = page.items;
      if (canDo(loadedMap, session.me, 'canAcceptProposals')) {
        await loadProposals(mapId);
      }
    } catch (error) {
      failure = describeError(error);
    }
  }

  async function loadProposals(mapId: string): Promise<void> {
    const page = await api.call('listProposals', { params: { mapId }, query: { status: 'pending' } });
    proposals = page.items;
  }

  async function refreshStops(): Promise<void> {
    const page = await api.call('listStops', { params: { mapId: params.mapId }, query: { limit: 100 } });
    stops = page.items;
  }

  function startProposal(): void {
    failure = null;
    notice = null;
    proposing = true;
  }

  function cancelProposal(): void {
    proposing = false;
  }

  async function sendProposal(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (planDraft === null) {
      return;
    }
    failure = null;
    busy = true;
    try {
      await api.call('createProposal', { params: { mapId: params.mapId }, body: { updateBase64: planDraft.exportProposal() } });
      proposing = false;
      notice = t('plan.proposeSent');
    } catch (error) {
      failure = describeError(error);
    } finally {
      busy = false;
    }
  }

  async function acceptProposal(proposal: Proposal): Promise<void> {
    failure = null;
    try {
      await api.call('acceptProposal', { params: { mapId: params.mapId, proposalId: proposal.id } });
      proposals = proposals.filter((candidate) => candidate.id !== proposal.id);
    } catch (error) {
      failure = describeError(error);
    }
  }

  async function declineProposal(proposal: Proposal): Promise<void> {
    failure = null;
    try {
      await api.call('declineProposal', { params: { mapId: params.mapId, proposalId: proposal.id } });
      proposals = proposals.filter((candidate) => candidate.id !== proposal.id);
    } catch (error) {
      failure = describeError(error);
    }
  }

  async function search(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    failure = null;
    try {
      const response = await api.call('geocode', { query: { q: searchText } });
      candidates = response.results;
    } catch (error) {
      failure = describeError(error);
    }
  }

  async function addStop(candidate: GeocodeCandidate): Promise<void> {
    busy = true;
    failure = null;
    try {
      const place = await api.call('createPlace', { body: { candidateToken: candidate.candidateToken } });
      const scheduled = scheduledAt;
      await api.call('createStop', {
        params: { mapId: params.mapId },
        body: {
          placeId: place.id,
          scheduledAt: scheduled,
          timezone: scheduled === null ? null : Intl.DateTimeFormat().resolvedOptions().timeZone,
        },
      });
      notice = t('plan.placeAdded');
      candidates = [];
      searchText = '';
      await refreshStops();
    } catch (error) {
      failure = describeError(error);
    } finally {
      busy = false;
    }
  }

  async function removeStop(stopId: string): Promise<void> {
    failure = null;
    try {
      await api.call('deleteStop', { params: { mapId: params.mapId, stopId } });
      await refreshStops();
    } catch (error) {
      failure = describeError(error);
    }
  }

  function stopTitle(stop: Stop): string {
    return stop.place?.name ?? stop.label ?? t('plan.unnamedStop');
  }
</script>

<section aria-labelledby="plan-title">
  <h1 id="plan-title">{map ? map.name : t('plan.title')}</h1>
  <MapSectionNav mapId={params.mapId} current="plan" {map} />

  {#if failure}
    <Notice tone="error" message={failure} onDismiss={() => (failure = null)} />
  {/if}
  {#if notice}
    <Notice tone="success" message={notice} onDismiss={() => (notice = null)} />
  {/if}
  {#if connectionStatus === 'connecting'}
    <p role="status">{t('plan.connecting')}</p>
  {:else if connectionStatus === 'disconnected'}
    <p role="status">{t('plan.offlineLocal')}</p>
  {/if}

  {#if map && planReadOnly}
    <p>{t('plan.readOnly')}</p>
  {/if}

  <div class="toolbar" role="toolbar" aria-label={t('plan.editorLabel')}>
    <button type="button" class="button button-quiet" disabled={planReadOnly} onclick={() => planDocument?.undo()}>
      {t('plan.undo')}
    </button>
    <button type="button" class="button button-quiet" disabled={planReadOnly} onclick={() => planDocument?.redo()}>
      {t('plan.redo')}
    </button>
  </div>
  <div class="editor" bind:this={editorHost} role="group" aria-label={t('plan.editorLabel')}></div>

  {#if map && planReadOnly && canPropose}
    {#if proposing}
      <form class="proposal" onsubmit={sendProposal} aria-labelledby="proposal-title">
        <h2 id="proposal-title">{t('plan.proposeMode')}</h2>
        <div class="editor" bind:this={proposalHost} role="group" aria-label={t('plan.proposeMode')}></div>
        <div class="actions">
          <button type="submit" class="button" disabled={busy}>{t('plan.proposeSubmit')}</button>
          <button type="button" class="button button-quiet" onclick={cancelProposal}>{t('common.cancel')}</button>
        </div>
      </form>
    {:else}
      <button type="button" class="button" onclick={startProposal}>{t('plan.proposeStart')}</button>
    {/if}
  {/if}

  {#if canAccept}
    <h2>{t('plan.proposalsTitle')}</h2>
    {#if proposals.length === 0}
      <p>{t('plan.noProposals')}</p>
    {:else}
      <ul class="stop-list">
        {#each proposals as proposal (proposal.id)}
          <li>
            <span>{t('plan.proposalBy', { name: proposal.proposedBy?.label ?? t('audit.unknownActor') })}</span>
            <button type="button" class="button" onclick={() => acceptProposal(proposal)}>{t('plan.proposalAccept')}</button>
            <button type="button" class="button button-quiet" onclick={() => declineProposal(proposal)}>{t('plan.proposalDecline')}</button>
          </li>
        {/each}
      </ul>
    {/if}
  {/if}

  <h2>{t('plan.stopsTitle')}</h2>
  {#if stops.length === 0}
    <p>{t('plan.noStops')}</p>
  {/if}

  {#each grouped.dated as day (day.key)}
    <h3>{day.key}</h3>
    <ul class="stop-list">
      {#each day.stops as stop (stop.id)}
        <li>
          <span>{stopTitle(stop)}</span>
          {#if stop.scheduledAt}<span class="meta">{formatDate(stop.scheduledAt)}</span>{/if}
          {#if canEditStops}
            <button type="button" class="button button-quiet" onclick={() => removeStop(stop.id)}>
              {t('plan.stopDelete', { name: stopTitle(stop) })}
            </button>
          {/if}
        </li>
      {/each}
    </ul>
  {/each}

  {#if grouped.unscheduled.length > 0}
    <h3>{t('plan.unscheduled')}</h3>
    <ul class="stop-list">
      {#each grouped.unscheduled as stop (stop.id)}
        <li>
          <span>{stopTitle(stop)}</span>
          {#if canEditStops}
            <button type="button" class="button button-quiet" onclick={() => removeStop(stop.id)}>
              {t('plan.stopDelete', { name: stopTitle(stop) })}
            </button>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}

  {#if canEditStops}
    <h3>{t('plan.addStop')}</h3>
    <form class="inline" onsubmit={search}>
      <label>
        {t('plan.searchLabel')}
        <input name="place" bind:value={searchText} required />
      </label>
      <DateTimeField id="plan-stop-date" label={t('plan.stopDate')} bind:value={scheduledAt} />
      <Button type="submit">{t('plan.searchSubmit')}</Button>
    </form>
    {#if candidates.length === 0 && searchText !== ''}
      <p class="meta">{t('plan.noResults')}</p>
    {/if}
    {#if candidates.length > 0}
      <h4>{t('plan.searchResults')}</h4>
      <ul class="stop-list">
        {#each candidates as candidate (candidate.candidateToken)}
          <li>
            <span>{candidate.name}, {candidate.address.formatted}</span>
            <button type="button" class="button" disabled={busy} onclick={() => addStop(candidate)}>
              {t('plan.chooseResult', { name: candidate.name })}
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  {/if}
</section>

<style>
  .toolbar {
    display: flex;
    gap: var(--space-2);
    margin-bottom: var(--space-2);
  }

  .editor {
    min-height: 12rem;
    padding: var(--space-4);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--ink);
  }

  .proposal {
    display: grid;
    gap: var(--space-3);
    margin-top: var(--space-4);
  }

  .actions {
    display: flex;
    gap: var(--space-2);
  }

  .inline {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
    align-items: flex-end;
  }

  label {
    display: grid;
    gap: var(--space-1);
  }

  input {
    font: inherit;
    min-height: 44px;
    padding: var(--space-2);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--ink);
  }

  .stop-list {
    list-style: none;
    padding: 0;
  }

  .stop-list li {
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
