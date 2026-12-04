<!-- Map view page (#/maps/:mapId/map): stops as markers and route lines on MapLibre, with a notice when the map cannot render. Calls listStops, listMapStyles, listRouteOptions, listPlacePromotions. -->
<script lang="ts">
  import { api } from '../lib/api/client';
  import type { MapStyle, Promotion, RouteOption, Stop } from '../lib/api/generated';
  import { t } from '../lib/i18n';
  import { TRANSPORT_MODES } from '../lib/maps/transport';
  import { activePromotions, drawableRoutes, httpLink, markerPoints, placedStops, routeCollections } from '../lib/map/collections';
  import { createMapCanvas, type MapCanvas } from '../lib/map/maplibre';
  import { preferences } from '../lib/preferences/preferences.svelte';
  import { readToken } from '../lib/theme/tokens';
  import EmptyState from '../lib/ui/EmptyState.svelte';
  import { describeError } from '../lib/ui/errors';
  import Notice from '../lib/ui/Notice.svelte';
  import PageHeader from '../lib/ui/PageHeader.svelte';
  import Section from '../lib/ui/Section.svelte';

  interface Props {
    params: Record<string, string>;
  }

  type MapState = 'loading' | 'ready' | 'unavailable';

  const { params }: Props = $props();

  const mapId = $derived(params.mapId);

  let stops = $state<Stop[]>([]);
  let styles = $state<MapStyle[]>([]);
  let routes = $state<RouteOption[]>([]);
  let promotions = $state<Promotion[]>([]);
  let container = $state<HTMLElement | null>(null);
  let mapState = $state<MapState>('loading');
  let markerCount = $state(0);
  let routeCount = $state(0);
  let failure = $state<string | null>(null);

  let mapCanvas: MapCanvas | null = null;

  const styleUrl = $derived(
    (styles.find((candidate) => candidate.id === preferences.current.mapStyleId) ?? styles[0])?.styleUrl ?? null,
  );
  const placed = $derived(placedStops(stops));
  const legendRoutes = $derived(drawableRoutes(routes, stops));
  const offers = $derived(activePromotions(promotions, Date.now()));

  $effect(() => {
    const id = mapId;
    let current = true;
    failure = null;
    Promise.all([
      api.call('listStops', { params: { mapId: id }, query: { limit: 100 } }),
      api.call('listMapStyles'),
      api.call('listRouteOptions', { params: { mapId: id }, query: { limit: 100 } }),
    ])
      .then(([stopPage, styleList, routePage]) => {
        if (!current) {
          return;
        }
        stops = stopPage.items;
        styles = styleList.items;
        routes = routePage.items;
        if (styleList.items.length === 0) {
          mapState = 'unavailable';
        }
      })
      .catch((error: unknown) => {
        if (current) {
          failure = describeError(error);
        }
      });
    return () => {
      current = false;
    };
  });

  $effect(() => {
    const placeIds = [...new Set(stops.flatMap((stop) => (stop.place ? [stop.place.id] : [])))];
    let current = true;
    Promise.all(placeIds.map((placeId) => api.call('listPlacePromotions', { params: { placeId }, query: { limit: 10 } })))
      .then((pages) => {
        if (current) {
          promotions = pages.flatMap((page) => page.items);
        }
      })
      .catch((error: unknown) => {
        if (current) {
          failure = describeError(error);
        }
      });
    return () => {
      current = false;
    };
  });

  $effect(() => {
    const host = container;
    const style = styleUrl;
    if (!host || !style) {
      return;
    }
    let disposed = false;
    mapState = 'loading';
    createMapCanvas({
      container: host,
      style,
      center: [0, 20],
      zoom: 1.5,
      routeColor: readToken('--secondary'),
      onReady: () => {
        if (!disposed) {
          mapState = 'ready';
        }
      },
      onUnavailable: () => {
        if (!disposed) {
          mapCanvas = null;
          mapState = 'unavailable';
        }
      },
    })
      .then((instance) => {
        if (disposed) {
          instance?.remove();
          return;
        }
        if (instance === null) {
          mapState = 'unavailable';
          return;
        }
        mapCanvas = instance;
      })
      .catch(() => {
        if (!disposed) {
          mapState = 'unavailable';
        }
      });
    return () => {
      disposed = true;
      mapCanvas?.remove();
      mapCanvas = null;
    };
  });

  $effect(() => {
    if (mapState !== 'ready' || mapCanvas === null) {
      markerCount = 0;
      return;
    }
    markerCount = mapCanvas.setStops(markerPoints(placed, readToken('--primary')));
  });

  $effect(() => {
    if (mapState !== 'ready' || mapCanvas === null) {
      routeCount = 0;
      return;
    }
    const [solid, dashed] = routeCollections(routes, stops);
    routeCount = mapCanvas.setRoutes(solid, dashed);
  });

  function modeLabel(mode: RouteOption['mode']): string {
    const entry = TRANSPORT_MODES.find((candidate) => candidate.mode === mode);
    return entry ? t(entry.label) : mode;
  }

  function routeSummary(route: RouteOption): string {
    if (route.status !== 'ok' || route.durationSeconds === null) {
      return t('routes.noEstimate');
    }
    return t('routes.duration', { minutes: Math.round(route.durationSeconds / 60) });
  }
</script>

<PageHeader title={t('map.view.title')} description={t('map.view.intro')} />
{#if failure}
  <Notice tone="error" message={failure} onDismiss={() => (failure = null)} />
{/if}

{#if mapState === 'unavailable'}
  <Notice tone="info" message={t('map.view.unavailable')} />
{:else if mapState === 'loading'}
  <p role="status">{t('map.view.loadingMap')}</p>
{/if}

<div
  class="map-frame"
  bind:this={container}
  role="region"
  aria-label={t('a11y.mapRegion')}
  data-map-state={mapState}
  data-marker-count={markerCount}
  data-route-count={routeCount}
></div>

<Section title={t('map.view.legendStops')}>
  {#if placed.length === 0}
    <EmptyState message={t('map.view.noStops')} />
  {:else}
    <ol class="list">
      {#each placed as entry (entry.stop.id)}
        <li>{entry.stop.place?.name ?? entry.stop.label ?? ''}</li>
      {/each}
    </ol>
  {/if}
</Section>

<Section title={t('map.view.legendRoutes')}>
  {#if legendRoutes.length === 0}
    <EmptyState message={t('routes.empty')} />
  {:else}
    <ul class="list">
      {#each legendRoutes as route (route.id)}
        <li>{modeLabel(route.mode)}: {routeSummary(route)}</li>
      {/each}
    </ul>
  {/if}
</Section>

<Section title={t('map.view.promotions')}>
  {#if offers.length === 0}
    <EmptyState message={t('map.view.noPromotions')} />
  {:else}
    <ul class="list">
      {#each offers as promotion (promotion.id)}
        {@const link = httpLink(promotion.url)}
        <li>
          {#if link}
            <a href={link} rel="noopener noreferrer" target="_blank" aria-label={t('map.view.promoAria', { title: promotion.title })}>{promotion.title}</a>
          {:else}
            {promotion.title}
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</Section>

<style>
  .map-frame {
    width: 100%;
    height: 24rem;
    margin-bottom: var(--space-6);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius);
    overflow: hidden;
    background: var(--surface);
  }

  .list {
    display: grid;
    gap: var(--space-2);
    margin: 0;
    padding-left: var(--space-6);
  }
</style>
