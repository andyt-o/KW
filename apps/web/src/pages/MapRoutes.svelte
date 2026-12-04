<!-- Route options page (#/maps/:mapId/routes): request walking, vehicle, bus, train, or plane options between two stops, and mark one option per stop pair as preferred. Calls getMap, listStops, listRouteOptions, createRouteOptions, updateRouteOption. -->
<script lang="ts">
  import Star from 'lucide-svelte/icons/star';
  import { api } from '../lib/api/client';
  import type { MapModel, RouteOption, Stop } from '../lib/api/generated';
  import { t } from '../lib/i18n';
  import type { MessageKey } from '../lib/i18n/en';
  import { canDo } from '../lib/maps/permissions';
  import { TRANSPORT_MODES, type RouteMode } from '../lib/maps/transport';
  import { preferences } from '../lib/preferences/preferences.svelte';
  import { session } from '../lib/session/session.svelte';
  import MapSectionNav from '../lib/shell/MapSectionNav.svelte';
  import Button from '../lib/ui/Button.svelte';
  import Checkbox from '../lib/ui/Checkbox.svelte';
  import { describeError } from '../lib/ui/errors';
  import { formatDistanceValue } from '../lib/ui/format';
  import Notice from '../lib/ui/Notice.svelte';
  import Select from '../lib/ui/Select.svelte';

  interface Props {
    params: Record<string, string>;
  }

  const { params }: Props = $props();

  let map = $state<MapModel | null>(null);
  let stops = $state<Stop[]>([]);
  let options = $state<RouteOption[]>([]);
  let nextCursor = $state<string | null>(null);
  let fromStopId = $state('');
  let toStopId = $state('');
  let selectedModes = $state<RouteMode[]>(['walk']);
  let failure = $state<string | null>(null);
  let notice = $state<string | null>(null);
  let busy = $state(false);

  const canEditRoutes = $derived(map !== null && canDo(map, session.me, 'canEditRoutes'));
  const grouped = $derived(
    TRANSPORT_MODES.map((entry) => ({ ...entry, items: options.filter((option) => option.mode === entry.mode) })),
  );

  $effect(() => {
    const mapId = params.mapId;
    failure = null;
    Promise.all([
      api.call('getMap', { params: { mapId } }),
      api.call('listStops', { params: { mapId } }),
      api.call('listRouteOptions', { params: { mapId } }),
    ])
      .then(([loadedMap, stopPage, optionPage]) => {
        map = loadedMap;
        stops = stopPage.items;
        options = optionPage.items;
        nextCursor = optionPage.nextCursor;
      })
      .catch((error: unknown) => {
        failure = describeError(error);
      });
  });

  function stopLabel(stopId: string): string {
    const stop = stops.find((candidate) => candidate.id === stopId);
    return stop ? (stop.label ?? stop.place?.name ?? t('routes.unnamedStop')) : t('routes.unnamedStop');
  }

  function durationText(seconds: number | null): string {
    return seconds === null ? t('routes.unknown') : t('routes.duration', { minutes: Math.max(1, Math.round(seconds / 60)) });
  }

  function estimateText(option: RouteOption): string {
    if (option.status === 'no_estimate') {
      return t('routes.noEstimate');
    }
    return `${durationText(option.durationSeconds)} · ${distanceText(option.distanceMeters)}`;
  }

  function distanceText(meters: number | null): string {
    if (meters === null) {
      return t('routes.unknown');
    }
    const units = preferences.current.units;
    const unit: MessageKey = units === 'imperial' ? 'units.mi' : 'units.km';
    return t('routes.distance', { value: formatDistanceValue(meters, units), unit: t(unit) });
  }

  async function reloadOptions(mapId: string): Promise<void> {
    const page = await api.call('listRouteOptions', { params: { mapId } });
    options = page.items;
    nextCursor = page.nextCursor;
  }

  async function loadMore(): Promise<void> {
    failure = null;
    try {
      const page = await api.call('listRouteOptions', { params: { mapId: params.mapId }, query: { cursor: nextCursor ?? undefined } });
      options = [...options, ...page.items];
      nextCursor = page.nextCursor;
    } catch (error) {
      failure = describeError(error);
    }
  }

  const stopOptions = $derived(stops.map((stop) => ({ value: stop.id, label: stopLabel(stop.id) })));

  function toggleMode(mode: RouteMode, checked: boolean): void {
    selectedModes = checked ? [...selectedModes, mode] : selectedModes.filter((candidate) => candidate !== mode);
  }

  async function requestOptions(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    failure = null;
    notice = null;
    if (fromStopId === toStopId) {
      failure = t('routes.sameStops');
      return;
    }
    if (selectedModes.length === 0) {
      failure = t('routes.noModes');
      return;
    }
    busy = true;
    try {
      await api.call('createRouteOptions', {
        params: { mapId: params.mapId },
        body: { fromStopId, toStopId, modes: selectedModes },
      });
      await reloadOptions(params.mapId);
      notice = t('routes.requested');
    } catch (error) {
      failure = describeError(error);
    } finally {
      busy = false;
    }
  }

  async function setPreferred(option: RouteOption): Promise<void> {
    failure = null;
    notice = null;
    try {
      await api.call('updateRouteOption', {
        params: { mapId: params.mapId, routeOptionId: option.id },
        body: { isPreferred: !option.isPreferred },
      });
      await reloadOptions(params.mapId);
    } catch (error) {
      failure = describeError(error);
    }
  }
</script>

<section aria-labelledby="routes-title">
  <h1 id="routes-title">{t('routes.title')}</h1>
  <p>{t('routes.intro')}</p>
  <MapSectionNav mapId={params.mapId} current="routes" {map} />

  {#if failure}
    <Notice tone="error" message={failure} onDismiss={() => (failure = null)} />
  {/if}
  {#if notice}
    <Notice tone="success" message={notice} onDismiss={() => (notice = null)} />
  {/if}

  {#if canEditRoutes}
  <form class="panel stack" onsubmit={requestOptions} aria-labelledby="routes-request-title">
    <h2 id="routes-request-title">{t('routes.requestTitle')}</h2>
    {#if stops.length < 2}
      <p>{t('routes.needTwoStops')}</p>
    {/if}
    <Select
      id="routes-from"
      label={t('routes.from')}
      bind:value={fromStopId}
      options={[{ value: '', label: t('routes.choose') }, ...stopOptions]}
    />
    <Select
      id="routes-to"
      label={t('routes.to')}
      bind:value={toStopId}
      options={[{ value: '', label: t('routes.choose') }, ...stopOptions]}
    />
    <fieldset class="modes">
      <legend>{t('routes.modes')}</legend>
      {#each TRANSPORT_MODES as entry (entry.mode)}
        <Checkbox
          id={`route-mode-${entry.mode}`}
          label={t(entry.label)}
          checked={selectedModes.includes(entry.mode)}
          onchange={(checked) => toggleMode(entry.mode, checked)}
        />
      {/each}
    </fieldset>
    <div>
      <Button type="submit" disabled={busy || stops.length < 2}>{t('routes.request')}</Button>
    </div>
  </form>
  {/if}

  {#each grouped as group (group.mode)}
    {@const Icon = group.icon}
    <section class="mode-group" aria-labelledby={`mode-${group.mode}`}>
      <h2 id={`mode-${group.mode}`} class="mode-heading"><Icon size={24} strokeWidth={2} />{t(group.label)}</h2>
      {#if group.items.length === 0}
        <p>{t('routes.noneForMode')}</p>
      {:else}
        <ul class="option-list">
          {#each group.items as option (option.id)}
            <li class="option" class:preferred={option.isPreferred}>
              <p>{t('routes.between', { from: stopLabel(option.fromStopId), to: stopLabel(option.toStopId) })}</p>
              <p class="meta">{estimateText(option)}</p>
              {#if canEditRoutes}
                <button
                  type="button"
                  class="button button-quiet"
                  aria-pressed={option.isPreferred}
                  onclick={() => setPreferred(option)}
                >
                  <Star size={20} strokeWidth={2} fill={option.isPreferred ? 'currentColor' : 'none'} />
                  {t('routes.preferredToggle')}
                </button>
              {/if}
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  {/each}

  {#if nextCursor}
    <button type="button" class="button button-quiet" onclick={loadMore}>{t('common.loadMore')}</button>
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
    max-width: 32rem;
  }

  .modes {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
    border: 0;
    padding: 0;
    margin: 0;
  }

  .mode-heading {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }

  .option-list {
    list-style: none;
    margin: 0 0 var(--space-6);
    padding: 0;
    display: grid;
    gap: var(--space-3);
  }

  .option {
    border: 1px solid var(--line-strong);
    border-radius: var(--radius);
    background: var(--surface);
    padding: var(--space-3) var(--space-4);
  }

  .option.preferred {
    border-color: var(--secondary);
    border-width: 2px;
  }

  .meta {
    color: var(--ink-muted);
    font-size: var(--font-size-small);
  }

  .button-quiet {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
  }
</style>
