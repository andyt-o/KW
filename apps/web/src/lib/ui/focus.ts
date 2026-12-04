// Focus helpers for Dialog and Popover: a selector for tabbable elements and the wrap-around index for Tab. Used by Dialog.svelte and Popover.svelte.
export const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function nextFocusIndex(count: number, current: number, backwards: boolean): number {
  if (count === 0) {
    return -1;
  }
  if (current < 0 || current >= count) {
    return backwards ? count - 1 : 0;
  }
  if (backwards) {
    return current === 0 ? count - 1 : current - 1;
  }
  return current === count - 1 ? 0 : current + 1;
}
