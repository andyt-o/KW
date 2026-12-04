// Tests for nextFocusIndex, the wrap-around rule that keeps Tab focus inside dialogs.
import { describe, expect, it } from 'vitest';
import { nextFocusIndex } from './focus';

describe('nextFocusIndex', () => {
  it('moves forward and wraps from the last element to the first', () => {
    expect(nextFocusIndex(3, 0, false)).toBe(1);
    expect(nextFocusIndex(3, 2, false)).toBe(0);
  });

  it('moves backward and wraps from the first element to the last', () => {
    expect(nextFocusIndex(3, 1, true)).toBe(0);
    expect(nextFocusIndex(3, 0, true)).toBe(2);
  });

  it('starts at the edge when focus is outside the list', () => {
    expect(nextFocusIndex(3, -1, false)).toBe(0);
    expect(nextFocusIndex(3, -1, true)).toBe(2);
  });

  it('returns -1 when there is nothing to focus', () => {
    expect(nextFocusIndex(0, -1, false)).toBe(-1);
  });
});
