// Guest membership memory in local storage: the map id and guest name only, never the guest password. Used by the router and guest sign-in.
export const GUEST_STORAGE_KEY = 'waytogether.guest-membership';

export interface GuestMembership {
  mapId: string;
  guestName: string;
}

export function parseGuestMembership(text: string | null): GuestMembership | null {
  if (text === null) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== 'object' || parsed === null) {
      return null;
    }
    const { mapId, guestName } = parsed as Record<string, unknown>;
    return typeof mapId === 'string' && typeof guestName === 'string' ? { mapId, guestName } : null;
  } catch {
    return null;
  }
}

export function readGuestMembership(): GuestMembership | null {
  try {
    return parseGuestMembership(localStorage.getItem(GUEST_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function rememberGuestMembership(membership: GuestMembership): void {
  try {
    localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(membership));
  } catch {
    return;
  }
}

export function forgetGuestMembership(): void {
  try {
    localStorage.removeItem(GUEST_STORAGE_KEY);
  } catch {
    return;
  }
}
