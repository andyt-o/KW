// Tests for grouping plan stops into dated days in time order and an unscheduled list.
import { describe, expect, it } from 'vitest';
import type { Stop } from '../api/generated';
import { dayKeyFor, groupStops } from './stops';

function makeStop(id: string, scheduledAt: string | null, timezone: string | null): Stop {
  return {
    id,
    mapId: 'm-1',
    place: null,
    label: id,
    scheduledAt,
    timezone,
    section: null,
    createdAt: '2025-01-01T00:00:00Z',
  };
}

describe('dayKeyFor', () => {
  it('uses the stop timezone for the calendar day', () => {
    const instant = '2025-06-01T23:30:00Z';
    expect(dayKeyFor(instant, 'UTC')).toBe('2025-06-01');
    expect(dayKeyFor(instant, 'Europe/Paris')).toBe('2025-06-02');
  });

  it('falls back to the local day for an unknown timezone', () => {
    expect(dayKeyFor('2025-06-01T12:00:00Z', 'Not/AZone')).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe('groupStops', () => {
  it('groups dated stops by day in time order and lists undated stops separately', () => {
    const stops = [
      makeStop('late', '2025-06-02T18:00:00Z', 'UTC'),
      makeStop('loose', null, null),
      makeStop('early', '2025-06-01T09:00:00Z', 'UTC'),
      makeStop('same-day', '2025-06-01T15:00:00Z', 'UTC'),
    ];
    const grouped = groupStops(stops);

    expect(grouped.dated.map((day) => day.key)).toEqual(['2025-06-01', '2025-06-02']);
    expect(grouped.dated[0].stops.map((stop) => stop.id)).toEqual(['early', 'same-day']);
    expect(grouped.dated[1].stops.map((stop) => stop.id)).toEqual(['late']);
    expect(grouped.unscheduled.map((stop) => stop.id)).toEqual(['loose']);
  });

  it('returns no days for a plan with only undated stops', () => {
    const grouped = groupStops([makeStop('a', null, null)]);
    expect(grouped.dated).toEqual([]);
    expect(grouped.unscheduled).toHaveLength(1);
  });
});
