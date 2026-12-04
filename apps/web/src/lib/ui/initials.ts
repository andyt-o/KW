// Initials for Avatar: the first letter of up to two words in a display name. Used by Avatar.svelte.
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter((word) => word.length > 0);
  if (words.length === 0) {
    return '?';
  }
  const first = Array.from(words[0])[0] ?? '?';
  const second = words.length > 1 ? (Array.from(words[words.length - 1])[0] ?? '') : '';
  return `${first}${second}`.toLocaleUpperCase();
}
