// Builds map marker points, GeoJSON route collections, the legend list, and safe promotion links from stops, route options, and promotions for the map view page.
import type { Geometry, GeoJsonProperties, Feature, FeatureCollection } from 'geojson';
import type { Promotion, RouteOption, Stop } from '../api/generated';
import type { LngLat, MarkerPoint, RouteCollection } from './maplibre';

export interface PlacedStop {
  stop: Stop;
  lngLat: LngLat;
}

export function placedStops(stops: readonly Stop[]): PlacedStop[] {
  return stops.flatMap((stop) => (stop.place ? [{ stop, lngLat: [stop.place.longitude, stop.place.latitude] as LngLat }] : []));
}

export function markerPoints(placed: readonly PlacedStop[], color: string): MarkerPoint[] {
  return placed.map((entry) => ({ lngLat: entry.lngLat, color }));
}

export function drawableRoutes(options: readonly RouteOption[], stops: readonly Stop[]): RouteOption[] {
  const stopIds = new Set(stops.map((stop) => stop.id));
  return options.filter((option) => option.geometry !== null && stopIds.has(option.fromStopId));
}

export function routeCollections(
  options: readonly RouteOption[],
  stops: readonly Stop[],
): [solid: RouteCollection, dashed: RouteCollection] {
  const solid: FeatureCollection<Geometry, GeoJsonProperties> = { type: 'FeatureCollection', features: [] };
  const dashed: FeatureCollection<Geometry, GeoJsonProperties> = { type: 'FeatureCollection', features: [] };
  for (const option of drawableRoutes(options, stops)) {
    if (option.geometry === null) {
      continue;
    }
    const feature: Feature<Geometry, GeoJsonProperties> = {
      type: 'Feature',
      properties: { mode: option.mode, stopFrom: option.fromStopId, stopTo: option.toStopId },
      geometry: option.geometry,
    };
    (option.mode === 'vehicle' ? solid : dashed).features.push(feature);
  }
  return [solid, dashed];
}

export function activePromotions(promotions: readonly Promotion[], now: number): Promotion[] {
  return promotions.filter((promotion) => {
    const from = promotion.validFrom === null ? Number.NEGATIVE_INFINITY : Date.parse(promotion.validFrom);
    const to = promotion.validTo === null ? Number.POSITIVE_INFINITY : Date.parse(promotion.validTo);
    return from <= now && now <= to;
  });
}

export function httpLink(url: string | null): string | null {
  if (url === null) {
    return null;
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : null;
  } catch {
    return null;
  }
}
