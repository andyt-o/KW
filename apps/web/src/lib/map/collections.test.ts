// Tests for map view marker points and route collections built from stops and route options.
import { describe, expect, it } from 'vitest';
import type { RouteOption, Stop } from '../api/generated';
import { markerPoints, placedStops, routeCollections } from './collections';

function stop(id: string, coords: [number, number] | null): Stop {
  return {
    id,
    mapId: 'm-1',
    place: coords
      ? { id: `p-${id}`, name: id, longitude: coords[0], latitude: coords[1] } as Stop['place']
      : null,
    label: id,
    scheduledAt: null,
    timezone: null,
    section: null,
    createdAt: '2025-01-01T00:00:00Z',
  };
}

function route(id: string, mode: 'walk' | 'vehicle', fromStopId: string, geometry: boolean): RouteOption {
  return {
    id,
    mapId: 'm-1',
    fromStopId,
    toStopId: 'to',
    mode,
    status: geometry ? 'ok' : 'no_estimate',
    durationSeconds: geometry ? 600 : null,
    distanceMeters: geometry ? 800 : null,
    isPreferred: false,
    geometry: geometry ? { type: 'LineString', coordinates: [[1, 2], [3, 4]] } : null,
    fetchedAt: '2025-01-01T00:00:00Z',
  } as RouteOption;
}

describe('placedStops', () => {
  it('keeps only stops with a place and uses longitude then latitude', () => {
    const placed = placedStops([stop('a', [10, 20]), stop('b', null)]);
    expect(placed).toHaveLength(1);
    expect(placed[0]?.stop.id).toBe('a');
    expect(placed[0]?.lngLat).toEqual([10, 20]);
  });
});

describe('markerPoints', () => {
  it('maps placed stops to marker points with the given colour', () => {
    const points = markerPoints(placedStops([stop('a', [1, 2])]), '#123');
    expect(points).toEqual([{ lngLat: [1, 2], color: '#123' }]);
  });
});

describe('routeCollections', () => {
  const stops = [stop('from', [0, 0])];

  it('puts vehicle routes in the solid collection and walk routes in the dashed one', () => {
    const [solid, dashed] = routeCollections(
      [route('r1', 'vehicle', 'from', true), route('r2', 'walk', 'from', true)],
      stops,
    );
    expect(solid.features.map((feature) => feature.properties?.mode)).toEqual(['vehicle']);
    expect(dashed.features.map((feature) => feature.properties?.mode)).toEqual(['walk']);
  });

  it('skips routes without geometry and routes from unknown stops', () => {
    const [solid, dashed] = routeCollections(
      [route('r1', 'vehicle', 'from', false), route('r2', 'walk', 'missing', true)],
      stops,
    );
    expect(solid.features).toHaveLength(0);
    expect(dashed.features).toHaveLength(0);
  });

  it('returns empty collections for no options', () => {
    const [solid, dashed] = routeCollections([], stops);
    expect(solid).toEqual({ type: 'FeatureCollection', features: [] });
    expect(dashed).toEqual({ type: 'FeatureCollection', features: [] });
  });
});
