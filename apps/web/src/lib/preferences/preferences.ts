// Preference defaults, validation, local storage, and DOM application for the web shell. Used by the preference store and its tests.
import type { Preferences } from '../api/generated';

export const PREFERENCES_STORAGE_KEY = 'waytogether.preferences';

export const DEFAULT_PREFERENCES: Preferences = {
  theme: 'notebook',
  colorMode: 'system',
  accentColor: 'preset-1',
  fontFamily: 'fraunces-inter',
  zoomPercent: 100,
  textSize: 'default',
  density: 'comfortable',
  planFormat: 'paper',
  annotationStyle: 'sticky',
  showStickers: true,
  defaultAnnotationColor: 'neutral',
  mapStyleId: null,
  showMapLabels: true,
  routeLineStyle: 'solid',
  reducedMotion: 'system',
  highContrast: false,
  focusRing: 'default',
  locale: 'en',
  timeFormat: '24h',
  dateOrder: 'day_first',
  units: 'metric',
};

const ZOOM_VALUES: readonly number[] = [90, 100, 110, 125, 150];
const TEXT_SCALE: Record<Preferences['textSize'], string> = { small: '0.9', default: '1', large: '1.2' };
const DENSITY_SCALE: Record<Preferences['density'], string> = { comfortable: '1', compact: '0.75' };

export interface PreferenceTarget {
  dataset: Record<string, string | undefined>;
  style: { setProperty(name: string, value: string): void };
}

export interface MediaState {
  prefersDark: boolean;
  prefersReducedMotion: boolean;
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[]): value is T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value);
}

export function isPreferences(value: unknown): value is Preferences {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    oneOf(candidate.theme, ['notebook', 'professional']) &&
    oneOf(candidate.colorMode, ['light', 'dark', 'system']) &&
    oneOf(candidate.accentColor, ['preset-1', 'preset-2', 'preset-3', 'preset-4', 'preset-5']) &&
    oneOf(candidate.fontFamily, ['fraunces-inter', 'system']) &&
    typeof candidate.zoomPercent === 'number' &&
    ZOOM_VALUES.includes(candidate.zoomPercent) &&
    oneOf(candidate.textSize, ['small', 'default', 'large']) &&
    oneOf(candidate.density, ['comfortable', 'compact']) &&
    oneOf(candidate.planFormat, ['paper', 'canvas']) &&
    oneOf(candidate.annotationStyle, ['sticky', 'flat']) &&
    typeof candidate.showStickers === 'boolean' &&
    oneOf(candidate.defaultAnnotationColor, [
      'neutral',
      'pastel-yellow',
      'pastel-blue',
      'pastel-green',
      'pastel-pink',
      'pastel-purple',
    ]) &&
    (candidate.mapStyleId === null || typeof candidate.mapStyleId === 'string') &&
    typeof candidate.showMapLabels === 'boolean' &&
    oneOf(candidate.routeLineStyle, ['solid', 'dashed']) &&
    oneOf(candidate.reducedMotion, ['on', 'off', 'system']) &&
    typeof candidate.highContrast === 'boolean' &&
    oneOf(candidate.focusRing, ['default', 'thick']) &&
    typeof candidate.locale === 'string' &&
    oneOf(candidate.timeFormat, ['12h', '24h']) &&
    oneOf(candidate.dateOrder, ['day_first', 'month_first']) &&
    oneOf(candidate.units, ['metric', 'imperial'])
  );
}

export function parsePreferences(text: string | null): Preferences {
  if (text === null) {
    return DEFAULT_PREFERENCES;
  }
  try {
    const parsed: unknown = JSON.parse(text);
    return isPreferences(parsed) ? parsed : DEFAULT_PREFERENCES;
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function resolveColorMode(preferences: Preferences, media: MediaState): 'light' | 'dark' {
  if (preferences.colorMode === 'system') {
    return media.prefersDark ? 'dark' : 'light';
  }
  return preferences.colorMode;
}

export function resolveReducedMotion(preferences: Preferences, media: MediaState): 'reduce' | 'full' {
  if (preferences.reducedMotion === 'system') {
    return media.prefersReducedMotion ? 'reduce' : 'full';
  }
  return preferences.reducedMotion === 'on' ? 'reduce' : 'full';
}

export function applyPreferences(preferences: Preferences, target: PreferenceTarget, media: MediaState): void {
  const data = target.dataset;
  data.theme = preferences.theme;
  data.colorMode = resolveColorMode(preferences, media);
  data.motion = resolveReducedMotion(preferences, media);
  data.contrast = preferences.highContrast ? 'high' : 'normal';
  data.focusRing = preferences.focusRing;
  data.font = preferences.fontFamily;
  data.density = preferences.density;
  data.textSize = preferences.textSize;
  data.accent = preferences.accentColor;
  data.planFormat = preferences.planFormat;
  data.annotationStyle = preferences.annotationStyle;
  data.stickers = preferences.showStickers ? 'on' : 'off';
  data.mapLabels = preferences.showMapLabels ? 'on' : 'off';
  data.routeLine = preferences.routeLineStyle;
  target.style.setProperty('--zoom-scale', String(preferences.zoomPercent / 100));
  target.style.setProperty('--text-scale', TEXT_SCALE[preferences.textSize]);
  target.style.setProperty('--density-scale', DENSITY_SCALE[preferences.density]);
}
