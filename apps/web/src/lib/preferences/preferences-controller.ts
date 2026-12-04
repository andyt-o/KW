// Preference state machine: applies each change at once, saves changes to the account in order, and rolls back to the last confirmed state on failure. Used by preferences.svelte.ts and its tests. Holds no Svelte runes.
import type { Preferences } from '../api/generated';

export interface PreferenceSink {
  save(preferences: Preferences): Promise<Preferences>;
  emit(preferences: Preferences): void;
  persistLocal(preferences: Preferences): void;
}

export class PreferenceController {
  private readonly sink: PreferenceSink;
  private current: Preferences;
  private confirmed: Preferences;
  private revision = 0;
  private sentRevision = 0;
  private chain: Promise<void> = Promise.resolve();

  constructor(sink: PreferenceSink, initial: Preferences) {
    this.sink = sink;
    this.current = initial;
    this.confirmed = initial;
  }

  snapshot(): Preferences {
    return this.current;
  }

  load(preferences: Preferences): void {
    this.current = preferences;
    this.confirmed = preferences;
    this.revision += 1;
    this.sentRevision = this.revision;
    this.sink.emit(preferences);
  }

  change(patch: Partial<Preferences>, signedIn: boolean): Promise<void> {
    this.setCurrent({ ...this.current, ...patch });
    if (!signedIn) {
      this.confirmed = this.current;
      this.sentRevision = this.revision;
      this.sink.persistLocal(this.current);
      return this.chain;
    }
    const run = this.chain.then(() => this.sync());
    this.chain = run.catch(() => undefined);
    return run;
  }

  private setCurrent(preferences: Preferences): void {
    this.current = preferences;
    this.revision += 1;
    this.sink.emit(preferences);
  }

  private async sync(): Promise<void> {
    while (this.sentRevision !== this.revision) {
      const sentAt = this.revision;
      const body = this.current;
      try {
        const saved = await this.sink.save(body);
        this.confirmed = saved;
        this.sentRevision = sentAt;
        if (sentAt === this.revision) {
          this.current = saved;
          this.sink.emit(saved);
        }
      } catch (error) {
        this.current = this.confirmed;
        this.revision += 1;
        this.sentRevision = this.revision;
        this.sink.emit(this.confirmed);
        throw error;
      }
    }
  }
}
