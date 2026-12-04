// Reads design token values from computed CSS custom properties, for code that cannot use var() (MapLibre paint, canvas).
export function readToken(name: string, fallback = 'black'): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value === '' ? fallback : value;
}
