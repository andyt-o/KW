// Time helpers that keep every stored timestamp as an ISO 8601 UTC string.
export function nowIso(): string {
  return new Date().toISOString();
}

export function isoAfterDays(days: number, from: Date = new Date()): string {
  return new Date(from.getTime() + days * 86_400_000).toISOString();
}

export function isoAfterMinutes(minutes: number, from: Date = new Date()): string {
  return new Date(from.getTime() + minutes * 60_000).toISOString();
}

export function isoBeforeMinutes(minutes: number, from: Date = new Date()): string {
  return isoAfterMinutes(-minutes, from);
}

export function nextUtcMonthStart(iso: string): string {
  const date = new Date(iso);
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1)).toISOString();
}

export function sameUtcMonth(a: Date, b: Date): boolean {
  return a.getUTCFullYear() === b.getUTCFullYear() && a.getUTCMonth() === b.getUTCMonth();
}
