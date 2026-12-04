// Tests for message lookup, placeholder filling, param typing, and the missing-key fallback of the i18n module.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { en, type MessageKey } from './en';
import { formatMessage, isMessageKey, t } from './index';

const PLACEHOLDER = /\{(\w+)\}/g;

function placeholdersIn(template: string): string[] {
  return [...template.matchAll(PLACEHOLDER)].map((match) => match[1] ?? '');
}

const messageKeys = Object.keys(en) as MessageKey[];

afterEach(() => {
  vi.restoreAllMocks();
});

describe('t', () => {
  it('returns the English string for a known key', () => {
    expect(t('app.name')).toBe('WayTogether');
  });

  it('fills named placeholders', () => {
    expect(t('error.RATE_LIMITED', { seconds: 30 })).toBe('Too many requests. Wait 30 seconds and try again.');
  });

  it('requires params for a literal key that has placeholders', () => {
    // @ts-expect-error error.RATE_LIMITED has a {seconds} placeholder, so the call must pass params.
    expect(t('error.RATE_LIMITED')).toContain('{seconds}');
  });

  it('rejects params with a missing placeholder name', () => {
    // @ts-expect-error the placeholder is {seconds}, not {delay}.
    expect(t('error.RATE_LIMITED', { delay: 30 })).toContain('{seconds}');
  });

  it('does not require params for a literal key without placeholders', () => {
    expect(t('members.title')).toBe('Members');
  });

  it('returns the key and warns once when the key is missing', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const missing = 'no.such.key' as MessageKey;
    expect(t(missing)).toBe('no.such.key');
    t(missing);
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

describe('catalog placeholders', () => {
  const withPlaceholders = messageKeys.filter((key) => placeholdersIn(en[key]).length > 0);

  it('has placeholder keys to check', () => {
    expect(withPlaceholders.length).toBeGreaterThan(0);
  });

  it.each(withPlaceholders)('fills every placeholder in %s when params are given', (key) => {
    const params = Object.fromEntries(placeholdersIn(en[key]).map((name) => [name, 'VALUE']));
    const result = t(key, params);
    expect(result).not.toMatch(PLACEHOLDER);
    expect(result).toContain('VALUE');
  });
});

describe('isMessageKey', () => {
  it('accepts catalog keys and rejects others', () => {
    expect(isMessageKey('error.FORBIDDEN')).toBe(true);
    expect(isMessageKey('error.CONSTRUCTOR')).toBe(false);
    expect(isMessageKey('toString')).toBe(false);
  });
});

describe('formatMessage', () => {
  it('leaves placeholders without a value in place', () => {
    expect(formatMessage('Hi {name}, {count} left', { name: 'Ada' })).toBe('Hi Ada, {count} left');
  });
});
