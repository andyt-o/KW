// Reactive preference store for components: exposes the current preferences as $state and applies them to the document root. Used by the shell, pages, and App.svelte. Change logic lives in preferences-controller.ts.
import { untrack } from 'svelte';
import { api } from '../api/client';
import type { Preferences } from '../api/generated';
import { PreferenceController } from './preferences-controller';
import { applyPreferences, DEFAULT_PREFERENCES, PREFERENCES_STORAGE_KEY, parsePreferences } from './preferences';

class PreferenceStore {
  current = $state<Preferences>(DEFAULT_PREFERENCES);
  prefersDark = $state(false);
  prefersReducedMotion = $state(false);

  private readonly controller = new PreferenceController(
    {
      save: (preferences) => api.call('updatePreferences', { body: preferences }),
      emit: (preferences) => {
        this.current = preferences;
        this.apply();
      },
      persistLocal: writeLocal,
    },
    DEFAULT_PREFERENCES,
  );

  apply(): void {
    untrack(() =>
      applyPreferences(this.current, document.documentElement, {
        prefersDark: this.prefersDark,
        prefersReducedMotion: this.prefersReducedMotion,
      }),
    );
  }

  loadLocal(): void {
    this.controller.load(readLocal());
  }

  async loadAccount(): Promise<void> {
    this.controller.load(await api.call('getPreferences'));
  }

  update(patch: Partial<Preferences>, signedIn: boolean): Promise<void> {
    return this.controller.change(patch, signedIn);
  }

  reset(signedIn: boolean): Promise<void> {
    return this.controller.change(DEFAULT_PREFERENCES, signedIn);
  }

  watchSystemMedia(): () => void {
    const dark = window.matchMedia('(prefers-color-scheme: dark)');
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = (): void => {
      this.prefersDark = dark.matches;
      this.prefersReducedMotion = motion.matches;
      this.apply();
    };
    sync();
    dark.addEventListener('change', sync);
    motion.addEventListener('change', sync);
    return () => {
      dark.removeEventListener('change', sync);
      motion.removeEventListener('change', sync);
    };
  }
}

function readLocal(): Preferences {
  try {
    return parsePreferences(localStorage.getItem(PREFERENCES_STORAGE_KEY));
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

function writeLocal(preferences: Preferences): void {
  try {
    localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(preferences));
  } catch {
    return;
  }
}

export const preferences = new PreferenceStore();
