<!-- Guest return page (#/maps/:mapId/guest): a returning guest enters their guest name and password. Calls createGuestSession. -->
<script lang="ts">
  import { api } from '../lib/api/client';
  import { t } from '../lib/i18n';
  import { rememberGuestMembership } from '../lib/session/guest';
  import { session } from '../lib/session/session.svelte';
  import Button from '../lib/ui/Button.svelte';
  import Card from '../lib/ui/Card.svelte';
  import { describeError } from '../lib/ui/errors';
  import Notice from '../lib/ui/Notice.svelte';
  import PageHeader from '../lib/ui/PageHeader.svelte';
  import TextField from '../lib/ui/TextField.svelte';

  interface Props {
    params: Record<string, string>;
  }

  const { params }: Props = $props();

  let guestName = $state('Guest ');
  let password = $state('');
  let busy = $state(false);
  let failure = $state<string | null>(null);

  async function submit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    busy = true;
    failure = null;
    try {
      const guest = await api.call('createGuestSession', {
        params: { mapId: params.mapId },
        body: { guestName, password },
      });
      const membership = { mapId: guest.mapId, guestName: guest.guestName };
      rememberGuestMembership(membership);
      session.rememberGuest(membership);
      window.location.hash = `#/maps/${guest.mapId}/plan`;
    } catch (error) {
      failure = describeError(error);
    } finally {
      busy = false;
    }
  }
</script>

<PageHeader title={t('guestSignIn.title')} description={t('guestSignIn.intro')} />

{#if failure}
  <Notice tone="error" message={failure} onDismiss={() => (failure = null)} />
{/if}

<Card>
  <form onsubmit={submit}>
    <label class="native-field">
      {t('guestSignIn.name')}
      <input name="guestName" required pattern="Guest [1-9][0-9]*" bind:value={guestName} />
    </label>
    <TextField
      id="guest-password"
      name="password"
      type="password"
      label={t('guestSignIn.passwordLabel')}
      maxlength={16}
      required
      bind:value={password}
    />
    <Button type="submit" loading={busy}>{t('guestSignIn.submit')}</Button>
  </form>
</Card>

<style>
  .native-field {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    margin-bottom: var(--space-4);
    font-weight: 600;
  }

  input {
    min-height: var(--touch-target);
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--ink);
    font: inherit;
  }
</style>
