// Locale-aware date and byte formatting for display text, plus datetime-local input values. Used by list, detail, and form pages.
export function formatDate(iso: string | null | undefined): string {
  if (!iso) {
    return '';
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

export function toLocalDateTimeInput(date: Date): string {
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function formatBytes(bytes: number): string {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(bytes);
}

const METERS_PER_MILE = 1609.344;

export function formatDistanceValue(meters: number, units: 'metric' | 'imperial'): string {
  const value = units === 'imperial' ? meters / METERS_PER_MILE : meters / 1000;
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(value);
}
