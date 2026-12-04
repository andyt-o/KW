<!-- Sign-up page (#/sign-up): creates an account after the current terms are accepted. Calls getCurrentTerms and createAccount through the session store. -->
<script lang="ts">
  import { api } from '../lib/api/client';
  import type { CurrentTerms } from '../lib/api/generated';
  import { t } from '../lib/i18n';
  import { session } from '../lib/session/session.svelte';
  import Button from '../lib/ui/Button.svelte';
  import Card from '../lib/ui/Card.svelte';
  import Checkbox from '../lib/ui/Checkbox.svelte';
  import { describeError } from '../lib/ui/errors';
  import Notice from '../lib/ui/Notice.svelte';
  import PageHeader from '../lib/ui/PageHeader.svelte';
  import TextField from '../lib/ui/TextField.svelte';

  let terms = $state<CurrentTerms | null>(null);
  let email = $state('');
  let username = $state('');
  let displayName = $state('');
  let password = $state('');
  let accepted = $state(false);
  let busy = $state(false);
  let failure = $state<string | null>(null);
  let termsFailure = $state<string | null>(null);

  $effect(() => {
    api
      .call('getCurrentTerms')
      .then((value) => {
        terms = value;
      })
      .catch((error: unknown) => {
        termsFailure = describeError(error);
      });
  });

  async function submit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (terms === null) {
      return;
    }
    busy = true;
    failure = null;
    try {
      await session.signUp({
        email,
        username,
        password,
        displayName: displayName.trim() === '' ? null : displayName.trim(),
        acceptedTermsVersion: terms.version,
      });
      window.location.hash = '#/maps';
    } catch (error) {
      failure = describeError(error);
    } finally {
      busy = false;
    }
  }
</script>

{#snippet termsLabel()}
  {terms ? t('signUp.terms', { version: terms.version }) : t('signUp.loadingTerms')}
  {#if terms}
    <a href={terms.url} rel="noopener noreferrer" target="_blank">{t('signUp.termsLink')}</a>
  {/if}
{/snippet}

<PageHeader title={t('signUp.title')} description={t('signUp.intro')} />

{#if termsFailure}
  <Notice tone="error" message={termsFailure} />
{/if}
{#if failure}
  <Notice tone="error" message={failure} onDismiss={() => (failure = null)} />
{/if}

<Card>
  <form onsubmit={submit}>
    <TextField
      id="sign-up-email"
      name="email"
      type="email"
      label={t('common.emailLabel')}
      autocomplete="email"
      required
      bind:value={email}
    />
    <label class="native-field">
      {t('common.usernameLabel')}
      <input
        name="username"
        autocomplete="username"
        required
        pattern="[A-Za-z0-9][A-Za-z0-9_\-]{'{2,31}'}"
        bind:value={username}
      />
    </label>
    <TextField
      id="sign-up-display-name"
      name="displayName"
      label={t('signUp.displayName')}
      autocomplete="nickname"
      bind:value={displayName}
    />
    <label class="native-field">
      {t('common.passwordLabel')}
      <input
        type="password"
        name="password"
        autocomplete="new-password"
        required
        minlength="8"
        maxlength="256"
        aria-describedby="password-hint"
        bind:value={password}
      />
      <span id="password-hint" class="hint">{t('signUp.passwordHint')}</span>
    </label>
    <Checkbox id="accept-terms" bind:checked={accepted} labelContent={termsLabel} />
    <Button type="submit" loading={busy} disabled={terms === null || !accepted}>{t('signUp.submit')}</Button>
  </form>
</Card>

<p><a href="#/sign-in">{t('signUp.hasAccount')}</a></p>

<style>
  .native-field {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    margin-bottom: var(--space-4);
    font-weight: 600;
  }

  .hint {
    color: var(--ink-muted);
    font-size: var(--font-size-small);
    font-weight: 400;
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
