<!-- Sign-in page (#/sign-in): email and password sign-in, then returns to the path in the return query. Calls createSession through the session store. -->
<script lang="ts">
  import { t } from '../lib/i18n';
  import { sanitizeReturnPath } from '../lib/router/match';
  import { router } from '../lib/router/router.svelte';
  import { session } from '../lib/session/session.svelte';
  import Button from '../lib/ui/Button.svelte';
  import Card from '../lib/ui/Card.svelte';
  import { describeError } from '../lib/ui/errors';
  import Notice from '../lib/ui/Notice.svelte';
  import PageHeader from '../lib/ui/PageHeader.svelte';
  import TextField from '../lib/ui/TextField.svelte';

  let email = $state('');
  let password = $state('');
  let busy = $state(false);
  let failure = $state<string | null>(null);

  const returnPath = $derived(sanitizeReturnPath(router.query.get('return')) ?? '/maps');

  async function submit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    busy = true;
    failure = null;
    try {
      await session.signIn({ email, password });
      window.location.hash = `#${returnPath}`;
    } catch (error) {
      failure = describeError(error);
    } finally {
      busy = false;
    }
  }
</script>

<PageHeader title={t('signIn.title')} description={t('signIn.intro')} />

{#if router.query.get('return')}
  <p class="hint">{t('signIn.returnHint')}</p>
{/if}
{#if failure}
  <Notice tone="error" message={failure} onDismiss={() => (failure = null)} />
{/if}

<Card>
  <form onsubmit={submit}>
    <TextField
      id="sign-in-email"
      name="email"
      type="email"
      label={t('common.emailLabel')}
      autocomplete="email"
      required
      bind:value={email}
    />
    <TextField
      id="sign-in-password"
      name="password"
      type="password"
      label={t('common.passwordLabel')}
      autocomplete="current-password"
      required
      bind:value={password}
    />
    <Button type="submit" loading={busy}>{t('signIn.submit')}</Button>
  </form>
</Card>

<p>{t('signIn.noAccount')} <a href="#/sign-up">{t('shell.signUp')}</a></p>
<p class="hint">{t('signIn.guestHint')}</p>

<style>
  .hint {
    color: var(--ink-muted);
    font-size: var(--font-size-small);
  }
</style>
