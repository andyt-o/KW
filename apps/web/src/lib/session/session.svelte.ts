// Reactive session store: the signed-in account, sign-in and sign-out, and the remembered guest map. Read by the router and the shell.
import { api, WayTogetherError } from '../api/client';
import type { Me, SignInRequest, SignUpRequest } from '../api/generated';
import { readGuestMembership, type GuestMembership } from './guest';

class SessionStore {
  me = $state<Me | null>(null);
  loading = $state(true);
  guest = $state<GuestMembership | null>(readGuestMembership());

  get signedIn(): boolean {
    return this.me !== null;
  }

  async refresh(): Promise<void> {
    this.loading = true;
    try {
      this.me = await api.call('getMe');
    } catch (error) {
      if (!(error instanceof WayTogetherError) || error.code !== 'UNAUTHENTICATED') {
        throw error;
      }
      this.me = null;
    } finally {
      this.loading = false;
    }
  }

  async signIn(body: SignInRequest): Promise<void> {
    this.me = await api.call('createSession', { body });
  }

  async signUp(body: SignUpRequest): Promise<void> {
    this.me = await api.call('createAccount', { body });
  }

  async signOut(): Promise<void> {
    await api.call('deleteCurrentSession');
    this.me = null;
  }

  clearAccount(): void {
    this.me = null;
  }

  rememberGuest(membership: GuestMembership | null): void {
    this.guest = membership;
  }
}

export const session = new SessionStore();
