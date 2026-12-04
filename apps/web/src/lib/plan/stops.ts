// Groups plan stops into dated days in time order and an unscheduled list, using each stop's timezone. Used by the plan page.
import type { Stop } from '../api/generated';

export interface StopDay {
  key: string;
  stops: Stop[];
}

export interface GroupedStops {
  dated: StopDay[];
  unscheduled: Stop[];
}

export function dayKeyFor(scheduledAt: string, timezone: string | null): string {
  const date = new Date(scheduledAt);
  const options: Intl.DateTimeFormatOptions = { year: 'numeric', month: '2-digit', day: '2-digit' };
  try {
    return new Intl.DateTimeFormat('en-CA', { ...options, timeZone: timezone ?? undefined }).format(date);
  } catch {
    return new Intl.DateTimeFormat('en-CA', options).format(date);
  }
}

export function groupStops(stops: readonly Stop[]): GroupedStops {
  const days = new Map<string, Stop[]>();
  const unscheduled: Stop[] = [];
  const dated = stops
    .filter((stop) => stop.scheduledAt !== null)
    .sort((a, b) => Date.parse(a.scheduledAt ?? '') - Date.parse(b.scheduledAt ?? ''));
  for (const stop of stops) {
    if (stop.scheduledAt === null) {
      unscheduled.push(stop);
    }
  }
  for (const stop of dated) {
    const key = dayKeyFor(stop.scheduledAt ?? '', stop.timezone);
    const bucket = days.get(key);
    if (bucket) {
      bucket.push(stop);
    } else {
      days.set(key, [stop]);
    }
  }
  return {
    dated: [...days.entries()].map(([key, dayStops]) => ({ key, stops: dayStops })),
    unscheduled,
  };
}
