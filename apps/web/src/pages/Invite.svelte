<!-- Invitation page (#/invite/:token): previews the invitation, joins as an account or as a guest, and polls a pending guest request until it is decided. Calls previewInvitation, acceptInvitation, joinAsGuest, getGuestJoinStatus, setGuestPassword. -->
<script lang="ts">
  import { api } from '../lib/api/client';
  import type { InvitationPreview } from '../lib/api/generated';
  import { t } from '../lib/i18n';
  import { signInHash } from '../lib/router/match';
  import { rememberGuestMembership } from '../lib/session/guest';
  import { session } from '../lib/session/session.svelte';
  import { describeError } from '../lib/ui/errors';
  import { formatDate } from '../lib/ui/format';
  import Notice from '../lib/ui/Notice.svelte';
  import { startVisiblePolling } from '../lib/ui/visiblePoll';

  const GUEST_STATUS_INTERVAL_MS = 4000;

  interface Props {
    params: Record<string, string>;
  }

  const { params }: Props = $props();

  let preview = $state<InvitationPreview | null>(null);
  let failure = $state<string | null>(null);
  let notice = $state<string | null>(null);
  let guestPassword = $state('');
  let pendingJoinRequestId = $state<string | null>(null);
  let pendingPassword = '';
  let busy = $state(false);

  const invitePath = $derived(`/invite/${params.token}`);

  $effect(() => {
    const token = params.token;
    preview = null;
    failure = null;
    api
      .call('previewInvitation', { params: { token } })
      .then((value) => {
        preview = value;
      })
      .catch((error: unknown) => {
        failure = describeError(error);
      });
  });

  async function acceptAsAccount(): Promise<void> {
    busy = true;
    failure = null;
    try {
      const result = await api.call('acceptInvitation', { params: { token: params.token } });
      if (result.status === 'joined') {
        window.location.hash = `#/maps/${result.mapId}/plan`;
      } else {
        notice = t('invite.acceptedPending');
      }
    } catch (error) {
      failure = describeError(error);
    } finally {
      busy = false;
    }
  }

  $effect(() => {
    const joinRequestId = pendingJoinRequestId;
    const token = params.token;
    if (joinRequestId === null) {
      return;
    }
    return startVisiblePolling({
      intervalMs: GUEST_STATUS_INTERVAL_MS,
      task: async () => {
        const status = await api.call('getGuestJoinStatus', { params: { token, joinRequestId } });
        if (status.status === 'pending_approval') {
          return;
        }
        pendingJoinRequestId = null;
        if (status.status === 'joined') {
          await finishGuestJoin(status.mapId, status.guestName);
        } else {
          notice = t(status.status === 'declined' ? 'invite.guestDeclined' : 'invite.guestExpired');
        }
      },
      onError: (error: unknown) => {
        pendingJoinRequestId = null;
        failure = describeError(error);
      },
    });
  });

  async function finishGuestJoin(mapId: string, guestName: string | null): Promise<void> {
    if (guestName !== null) {
      const membership = { mapId, guestName };
      rememberGuestMembership(membership);
      session.rememberGuest(membership);
    }
    if (pendingPassword !== '') {
      await api.call('setGuestPassword', { params: { mapId }, body: { password: pendingPassword } });
      pendingPassword = '';
    }
    window.location.hash = `#/maps/${mapId}/plan`;
  }

  async function joinAsGuest(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    busy = true;
    failure = null;
    try {
      const result = await api.call('joinAsGuest', { params: { token: params.token } });
      pendingPassword = guestPassword;
      if (result.status === 'pending_approval') {
        notice = t('invite.guestPending');
        pendingJoinRequestId = result.joinRequestId;
        return;
      }
      if (result.status !== 'joined') {
        notice = t(result.status === 'declined' ? 'invite.guestDeclined' : 'invite.guestExpired');
        return;
      }
      await finishGuestJoin(result.mapId, result.guestName);
    } catch (error) {
      failure = describeError(error);
    } finally {
      busy = false;
    }
  }
</script>

<section aria-labelledby="invite-title">
  <h1 id="invite-title">{t('invite.title')}</h1>

  {#if failure}
    <Notice tone="error" message={failure} onDismiss={() => (failure = null)} />
  {/if}
  {#if notice}
    <Notice tone="success" message={notice} />
  {/if}

  {#if preview}
    <dl>
      <dt>{t('invite.mapName')}</dt>
      <dd>{preview.mapName}</dd>
      <dt>{t('common.role')}</dt>
      <dd>{preview.roleName}</dd>
    </dl>
    <p>{t('common.expires', { date: formatDate(preview.expiresAt) })}</p>
    <p>{t('invite.role', { role: preview.roleName })}</p>

    {#if session.signedIn}
      <button type="button" class="button" disabled={busy} onclick={acceptAsAccount}>{t('invite.accept')}</button>
    {:else}
      <p>
        {t('invite.signInFirst')}
        <a href={signInHash(invitePath)}>{t('invite.signInLink')}</a>
      </p>
      <h2>{t('invite.guestTitle')}</h2>
      <p>{t('invite.guestIntro')}</p>
      <form class="stack" onsubmit={joinAsGuest}>
        <label>
          {t('invite.guestPassword')}
          <input
            type="password"
            name="guestPassword"
            autocomplete="new-password"
            maxlength="16"
            bind:value={guestPassword}
          />
        </label>
        <div>
          <button type="submit" class="button" disabled={busy}>{t('invite.guestJoin')}</button>
        </div>
      </form>
    {/if}
  {:else if !failure}
    <p>{t('invite.loading')}</p>
  {/if}
</section>

<style>
  .stack {
    display: grid;
    gap: var(--space-4);
    max-width: 28rem;
  }

  label {
    display: grid;
    gap: var(--space-1);
  }

  input {
    font: inherit;
    padding: var(--space-2);
    min-height: 44px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--ink);
  }
</style>
