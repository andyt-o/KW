// Tests for the datetime-local helpers: empty and invalid input map to null, valid input round-trips.
import { describe, expect, it } from 'vitest';
import { fromIsoToLocal, toIsoOrNull } from './datetime';

describe('toIsoOrNull', () => {
  it('returns null for empty or invalid input', () => {
    expect(toIsoOrNull('')).toBeNull();
    expect(toIsoOrNull('   ')).toBeNull();
    expect(toIsoOrNull('not a date')).toBeNull();
  });

  it('converts a local date and time to an ISO string', () => {
    const iso = toIsoOrNull('2030-05-14T09:30');
    expect(iso).not.toBeNull();
    expect(new Date(iso ?? '').getTime()).toBe(new Date(2030, 4, 14, 9, 30).getTime());
  });
});

describe('fromIsoToLocal', () => {
  it('returns an empty string for a missing or invalid value', () => {
    expect(fromIsoToLocal(null)).toBe('');
    expect(fromIsoToLocal('nope')).toBe('');
  });

  it('round-trips through toIsoOrNull', () => {
    const local = '2030-05-14T09:30';
    expect(fromIsoToLocal(toIsoOrNull(local))).toBe(local);
  });
});
