// Tests for preference parsing, color-mode resolution, and DOM application through a stub target.
import { describe, expect, it } from 'vitest';
import { DEFAULT_PREFERENCES, applyPreferences, parsePreferences, type PreferenceTarget } from './preferences';

function stubTarget(): { target: PreferenceTarget; dataset: Record<string, string | undefined>; properties: Record<string, string> } {
  const dataset: Record<string, string | undefined> = {};
  const properties: Record<string, string> = {};
  return {
    dataset,
    properties,
    target: {
      dataset,
      style: { setProperty: (name, value) => (properties[name] = value) },
    },
  };
}

const LIGHT_SYSTEM = { prefersDark: false, prefersReducedMotion: false };

describe('parsePreferences', () => {
  it('returns defaults when nothing is stored or the stored value is invalid', () => {
    expect(parsePreferences(null)).toEqual(DEFAULT_PREFERENCES);
    expect(parsePreferences('not json')).toEqual(DEFAULT_PREFERENCES);
    expect(parsePreferences('{"theme":"neon"}')).toEqual(DEFAULT_PREFERENCES);
  });
});

describe('applyPreferences', () => {
  it('sets data attributes for the theme and resolves system color mode', () => {
    const { target, dataset } = stubTarget();
    applyPreferences(DEFAULT_PREFERENCES, target, { prefersDark: true, prefersReducedMotion: false });
    expect(dataset.theme).toBe('notebook');
    expect(dataset.colorMode).toBe('dark');
    expect(dataset.motion).toBe('full');
    expect(dataset.contrast).toBe('normal');
  });

  it('uses the explicit color mode over the system setting', () => {
    const { target, dataset } = stubTarget();
    applyPreferences({ ...DEFAULT_PREFERENCES, colorMode: 'light' }, target, { prefersDark: true, prefersReducedMotion: false });
    expect(dataset.colorMode).toBe('light');
  });

  it('writes zoom, text, and density scales as custom properties', () => {
    const { target, properties } = stubTarget();
    applyPreferences(
      { ...DEFAULT_PREFERENCES, zoomPercent: 125, textSize: 'large', density: 'compact' },
      target,
      LIGHT_SYSTEM,
    );
    expect(properties['--zoom-scale']).toBe('1.25');
    expect(properties['--text-scale']).toBe('1.2');
    expect(properties['--density-scale']).toBe('0.75');
  });

  it('reflects reduced motion and high contrast as data attributes', () => {
    const { target, dataset } = stubTarget();
    applyPreferences(
      { ...DEFAULT_PREFERENCES, reducedMotion: 'on', highContrast: true, focusRing: 'thick' },
      target,
      LIGHT_SYSTEM,
    );
    expect(dataset.motion).toBe('reduce');
    expect(dataset.contrast).toBe('high');
    expect(dataset.focusRing).toBe('thick');
  });
});
