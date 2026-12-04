// Tests for the datetime-local value formatter used by the members page invitation form.
import { describe, expect, it } from 'vitest';
import { toLocalDateTimeInput } from './format';

describe('toLocalDateTimeInput', () => {
  it('formats local date and time with zero padding for datetime-local inputs', () => {
    expect(toLocalDateTimeInput(new Date(2025, 0, 5, 7, 3))).toBe('2025-01-05T07:03');
  });

  it('keeps two-digit months, days, hours, and minutes unchanged', () => {
    expect(toLocalDateTimeInput(new Date(2030, 11, 31, 23, 59))).toBe('2030-12-31T23:59');
  });
});
