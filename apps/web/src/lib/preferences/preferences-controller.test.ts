// Tests for PreferenceController: synchronous apply, ordered saves, the theme-plus-color-mode race, and rollback on failure.
import { describe, expect, it } from 'vitest';
import type { Preferences } from '../api/generated';
import { PreferenceController, type PreferenceSink } from './preferences-controller';
import { DEFAULT_PREFERENCES } from './preferences';

interface Pending {
  body: Preferences;
  resolve(value: Preferences): void;
  reject(error: Error): void;
}

function fakeSink(): { sink: PreferenceSink; emitted: Preferences[]; pending: Pending[]; local: Preferences[] } {
  const emitted: Preferences[] = [];
  const pending: Pending[] = [];
  const local: Preferences[] = [];
  const sink: PreferenceSink = {
    save: (body) =>
      new Promise<Preferences>((resolve, reject) => {
        pending.push({ body, resolve, reject });
      }),
    emit: (preferences) => emitted.push(preferences),
    persistLocal: (preferences) => local.push(preferences),
  };
  return { sink, emitted, pending, local };
}

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe('PreferenceController', () => {
  it('applies a change before the save resolves', async () => {
    const { sink, emitted, pending } = fakeSink();
    const controller = new PreferenceController(sink, DEFAULT_PREFERENCES);
    void controller.change({ theme: 'professional' }, true);
    expect(emitted.at(-1)?.theme).toBe('professional');
    await flush();
    expect(pending).toHaveLength(1);
  });

  it('sends the theme and color mode together when both change before the first save starts', async () => {
    const { sink, pending } = fakeSink();
    const controller = new PreferenceController(sink, DEFAULT_PREFERENCES);
    const first = controller.change({ theme: 'professional' }, true);
    const second = controller.change({ colorMode: 'dark' }, true);
    await flush();
    expect(pending).toHaveLength(1);
    expect(pending[0].body).toEqual({ ...DEFAULT_PREFERENCES, theme: 'professional', colorMode: 'dark' });
    pending[0].resolve(pending[0].body);
    await Promise.all([first, second]);
    expect(controller.snapshot()).toEqual({ ...DEFAULT_PREFERENCES, theme: 'professional', colorMode: 'dark' });
  });

  it('sends a follow-up save with the latest state when a change arrives during an in-flight save', async () => {
    const { sink, emitted, pending } = fakeSink();
    const controller = new PreferenceController(sink, DEFAULT_PREFERENCES);
    const first = controller.change({ theme: 'professional' }, true);
    await flush();
    expect(pending).toHaveLength(1);

    const second = controller.change({ colorMode: 'dark' }, true);
    expect(emitted.at(-1)).toEqual({ ...DEFAULT_PREFERENCES, theme: 'professional', colorMode: 'dark' });

    pending[0].resolve({ ...DEFAULT_PREFERENCES, theme: 'professional' });
    await flush();
    expect(pending).toHaveLength(2);
    expect(pending[1].body).toEqual({ ...DEFAULT_PREFERENCES, theme: 'professional', colorMode: 'dark' });
    expect(emitted.at(-1)?.colorMode).toBe('dark');

    pending[1].resolve(pending[1].body);
    await Promise.all([first, second]);
    expect(controller.snapshot()).toEqual({ ...DEFAULT_PREFERENCES, theme: 'professional', colorMode: 'dark' });
  });

  it('adopts the server copy when no newer change arrived', async () => {
    const { sink, emitted, pending } = fakeSink();
    const controller = new PreferenceController(sink, DEFAULT_PREFERENCES);
    const done = controller.change({ zoomPercent: 125 }, true);
    await flush();
    const server = { ...DEFAULT_PREFERENCES, zoomPercent: 125 as const, units: 'imperial' as const };
    pending[0].resolve(server);
    await done;
    expect(emitted.at(-1)).toEqual(server);
  });

  it('rolls back to the last confirmed state and rejects when a save fails', async () => {
    const { sink, emitted, pending } = fakeSink();
    const controller = new PreferenceController(sink, DEFAULT_PREFERENCES);
    const done = controller.change({ theme: 'professional' }, true);
    await flush();
    pending[0].reject(new Error('network down'));
    await expect(done).rejects.toThrow('network down');
    expect(emitted.at(-1)).toEqual(DEFAULT_PREFERENCES);
    expect(controller.snapshot()).toEqual(DEFAULT_PREFERENCES);
  });

  it('persists signed-out changes locally without calling the account save', () => {
    const { sink, local, pending } = fakeSink();
    const controller = new PreferenceController(sink, DEFAULT_PREFERENCES);
    void controller.change({ colorMode: 'light' }, false);
    expect(pending).toHaveLength(0);
    expect(local.at(-1)?.colorMode).toBe('light');
  });

  it('load replaces the state without saving', () => {
    const { sink, emitted, pending } = fakeSink();
    const controller = new PreferenceController(sink, DEFAULT_PREFERENCES);
    controller.load({ ...DEFAULT_PREFERENCES, theme: 'professional' });
    expect(emitted.at(-1)?.theme).toBe('professional');
    expect(pending).toHaveLength(0);
  });
});
