// Single MapLibre wrapper: loads v6 on WebGL2, the v5 fallback on WebGL1, and reports unavailable when neither renders. Used by the map view page.
import 'maplibre-gl/dist/maplibre-gl.css';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import type { FeatureCollection, GeoJsonProperties, Geometry } from 'geojson';
import { supportsWebGL1, supportsWebGL2 } from './webgl';

export type LngLat = [number, number];
export type RouteCollection = FeatureCollection<Geometry, GeoJsonProperties>;

export interface MarkerPoint {
  lngLat: LngLat;
  color: string;
}

export interface MapCanvasOptions {
  container: HTMLElement;
  style: string;
  center: LngLat;
  zoom: number;
  routeColor: string;
  onReady: () => void;
  onUnavailable: () => void;
}

export interface MapCanvas {
  setStops(points: readonly MarkerPoint[]): number;
  setRoutes(solid: RouteCollection, dashed: RouteCollection): number;
  remove(): void;
}

const STYLE_TIMEOUT_MS = 20_000;
const EMPTY: RouteCollection = { type: 'FeatureCollection', features: [] };

interface MapErrorEvent {
  error?: Error;
  sourceId?: string;
}

interface SourceHandle {
  setData(data: RouteCollection): unknown;
}

function isSetDataSource(value: unknown): value is SourceHandle {
  return typeof value === 'object' && value !== null && 'setData' in value && typeof value.setData === 'function';
}

interface MapInstance {
  on(event: 'error', listener: (event: MapErrorEvent) => void): unknown;
  on(event: 'load', listener: () => void): unknown;
  addSource(id: string, source: { type: 'geojson'; data: RouteCollection }): unknown;
  getSource(id: string): unknown;
  addLayer(layer: LineLayer): unknown;
  jumpTo(options: { center: LngLat; zoom: number }): unknown;
  fitBounds(bounds: [LngLat, LngLat], options: { padding: number; maxZoom: number; duration: number }): unknown;
  remove(): void;
}

interface LineLayer {
  id: string;
  type: 'line';
  source: string;
  paint: { 'line-color': string; 'line-width': number; 'line-dasharray'?: number[] };
}

interface MarkerInstance {
  setLngLat(lngLat: LngLat): MarkerInstance;
  addTo(map: MapInstance): MarkerInstance;
  remove(): void;
}

interface MapLibreModule {
  Map: new (options: { container: HTMLElement; style: string; center: LngLat; zoom: number }) => MapInstance;
  Marker: new (options: { color: string }) => MarkerInstance;
}

function featureCount(collection: RouteCollection): number {
  return collection.features.length;
}

function build(lib: MapLibreModule, options: MapCanvasOptions): MapCanvas {
  const map = new lib.Map({
    container: options.container,
    style: options.style,
    center: options.center,
    zoom: options.zoom,
  });
  let markers: MarkerInstance[] = [];
  let loaded = false;
  let closed = false;
  let pendingStops: readonly MarkerPoint[] = [];
  let pendingRoutes = { solid: EMPTY, dashed: EMPTY };

  const timer = setTimeout(() => fail(), STYLE_TIMEOUT_MS);

  function fail(): void {
    if (closed || loaded) {
      return;
    }
    closed = true;
    clearTimeout(timer);
    map.remove();
    options.onUnavailable();
  }

  function clearMarkers(): void {
    for (const marker of markers) {
      marker.remove();
    }
    markers = [];
  }

  function applyStops(): number {
    clearMarkers();
    markers = pendingStops.map((point) => new lib.Marker({ color: point.color }).setLngLat(point.lngLat).addTo(map));
    fitToStops(pendingStops);
    return markers.length;
  }

  function fitToStops(points: readonly MarkerPoint[]): void {
    const first = points[0];
    if (!first) {
      return;
    }
    if (points.length === 1) {
      map.jumpTo({ center: first.lngLat, zoom: 13 });
      return;
    }
    const lngs = points.map((point) => point.lngLat[0]);
    const lats = points.map((point) => point.lngLat[1]);
    map.fitBounds(
      [
        [Math.min(...lngs), Math.min(...lats)],
        [Math.max(...lngs), Math.max(...lats)],
      ],
      { padding: 48, maxZoom: 15, duration: 0 },
    );
  }

  function applyRoutes(): number {
    const solid = map.getSource('routes-solid');
    const dashed = map.getSource('routes-dashed');
    if (isSetDataSource(solid)) {
      solid.setData(pendingRoutes.solid);
    }
    if (isSetDataSource(dashed)) {
      dashed.setData(pendingRoutes.dashed);
    }
    return featureCount(pendingRoutes.solid) + featureCount(pendingRoutes.dashed);
  }

  map.on('error', (event) => {
    if (!loaded && event.sourceId === undefined) {
      fail();
    }
  });

  map.on('load', () => {
    if (closed) {
      return;
    }
    loaded = true;
    clearTimeout(timer);
    map.addSource('routes-solid', { type: 'geojson', data: EMPTY });
    map.addSource('routes-dashed', { type: 'geojson', data: EMPTY });
    map.addLayer({
      id: 'routes-solid-line',
      type: 'line',
      source: 'routes-solid',
      paint: { 'line-color': options.routeColor, 'line-width': 4 },
    });
    map.addLayer({
      id: 'routes-dashed-line',
      type: 'line',
      source: 'routes-dashed',
      paint: { 'line-color': options.routeColor, 'line-width': 4, 'line-dasharray': [2, 2] },
    });
    applyStops();
    applyRoutes();
    options.onReady();
  });

  return {
    setStops(points) {
      pendingStops = points;
      if (!loaded || closed) {
        return 0;
      }
      return applyStops();
    },
    setRoutes(solid, dashed) {
      pendingRoutes = { solid, dashed };
      if (!loaded || closed) {
        return 0;
      }
      return applyRoutes();
    },
    remove() {
      clearTimeout(timer);
      if (closed) {
        return;
      }
      closed = true;
      clearMarkers();
      map.remove();
    },
  };
}

async function loadRenderer(): Promise<MapLibreModule | null> {
  if (supportsWebGL2()) {
    try {
      const lib = await import('maplibre-gl');
      lib.setWorkerUrl(maplibreWorkerUrl);
      return lib;
    } catch {
      return null;
    }
  }
  if (supportsWebGL1()) {
    try {
      await import('maplibre-gl-v5/dist/maplibre-gl.css');
      return await import('maplibre-gl-v5');
    } catch {
      return null;
    }
  }
  return null;
}

export async function createMapCanvas(options: MapCanvasOptions): Promise<MapCanvas | null> {
  const lib = await loadRenderer();
  if (lib === null) {
    return null;
  }
  return build(lib, options);
}
