// Tests for initials, the Avatar label helper.
import { describe, expect, it } from 'vitest';
import { initials } from './initials';

describe('initials', () => {
  it('uses the first letters of the first and last word', () => {
    expect(initials('Ada Lovelace Byron')).toBe('AB');
    expect(initials('  maya  ')).toBe('M');
  });

  it('falls back to a question mark for an empty name', () => {
    expect(initials('   ')).toBe('?');
  });

  it('keeps the first character of non-Latin names', () => {
    expect(initials('Ηλέκτρα Παπα')).toBe('ΗΠ');
  });
});
