<!-- Top bar with the brand, main navigation, an appearance menu, and an account menu. One row at 768px and wider, nav on a second row below. Mounted by App.svelte. -->
<script lang="ts">
  import Compass from 'lucide-svelte/icons/compass';
  import CreditCard from 'lucide-svelte/icons/credit-card';
  import Handshake from 'lucide-svelte/icons/handshake';
  import LogIn from 'lucide-svelte/icons/log-in';
  import LogOut from 'lucide-svelte/icons/log-out';
  import Map from 'lucide-svelte/icons/map';
  import Monitor from 'lucide-svelte/icons/monitor';
  import Moon from 'lucide-svelte/icons/moon';
  import Palette from 'lucide-svelte/icons/palette';
  import Settings from 'lucide-svelte/icons/settings';
  import Sun from 'lucide-svelte/icons/sun';
  import User from 'lucide-svelte/icons/user';
  import type { Preferences } from '../api/generated';
  import logoMark from '../../assets/art/logo-mark.webp';
  import { t } from '../i18n';
  import { preferences } from '../preferences/preferences.svelte';
  import { session } from '../session/session.svelte';
  import { THEMES } from '../theme/theme';
  import { describeError } from '../ui/errors';
  import FieldGroup from '../ui/FieldGroup.svelte';
  import Notice from '../ui/Notice.svelte';
  import Popover from '../ui/Popover.svelte';

  const COLOR_MODES: readonly Preferences['colorMode'][] = ['system', 'light', 'dark'];

  let failure = $state<string | null>(null);

  const ModeIcon = $derived(
    preferences.current.colorMode === 'light' ? Sun : preferences.current.colorMode === 'dark' ? Moon : Monitor,
  );

  async function setPreference(patch: Partial<Preferences>): Promise<void> {
    failure = null;
    try {
      await preferences.update(patch, session.signedIn);
    } catch (error) {
      failure = describeError(error);
    }
  }

  async function signOut(close: () => void): Promise<void> {
    failure = null;
    close();
    try {
      await session.signOut();
      window.location.hash = '#/';
    } catch (error) {
      failure = describeError(error);
    }
  }
</script>

<header class="topbar">
  <a class="brand" href="#/" aria-label={t('shell.home')}><img class="brand-mark" src={logoMark} alt="" width="28" height="28" aria-hidden="true" />{t('app.name')}</a>
  <nav class="main-nav" aria-label={t('shell.mainNav')}>
    <ul>
      {#if session.signedIn}
        <li><a href="#/maps"><Map size={24} strokeWidth={2} aria-hidden="true" />{t('shell.nav.maps')}</a></li>
        <li>
          <a href="#/settings/ownership-offers"><Handshake size={24} strokeWidth={2} aria-hidden="true" />{t('shell.nav.offers')}</a>
        </li>
        <li><a href="#/settings"><Settings size={24} strokeWidth={2} aria-hidden="true" />{t('shell.nav.settings')}</a></li>
      {/if}
      <li><a href="#/discover"><Compass size={24} strokeWidth={2} aria-hidden="true" />{t('shell.nav.discover')}</a></li>
    </ul>
  </nav>
  <div class="controls">
    <Popover panelLabel={t('shell.appearance')}>
      {#snippet trigger()}
        <Palette size={20} strokeWidth={2} aria-hidden="true" />
        <ModeIcon size={20} strokeWidth={2} aria-hidden="true" />
        <span class="visually-hidden">{t('shell.appearance')}</span>
      {/snippet}
      <FieldGroup legend={t('shell.themeLabel')}>
        {#each THEMES as theme (theme)}
          <label class="option">
            <input
              type="radio"
              name="appearance-theme"
              value={theme}
              checked={preferences.current.theme === theme}
              onchange={() => setPreference({ theme })}
            />
            <span>{t(`shell.theme.${theme}`)}</span>
          </label>
        {/each}
      </FieldGroup>
      <FieldGroup legend={t('shell.colorModeLabel')}>
        {#each COLOR_MODES as mode (mode)}
          <label class="option">
            <input
              type="radio"
              name="appearance-mode"
              value={mode}
              checked={preferences.current.colorMode === mode}
              onchange={() => setPreference({ colorMode: mode })}
            />
            <span>{t(`shell.colorMode.${mode}`)}</span>
          </label>
        {/each}
      </FieldGroup>
      <p class="hint">{t('shell.appearanceHint')}</p>
    </Popover>

    {#if session.signedIn}
      <Popover panelLabel={t('shell.accountMenu')}>
        {#snippet trigger()}
          <User size={20} strokeWidth={2} aria-hidden="true" />
          <span class="account-name">{session.me?.label ?? t('shell.account')}</span>
          <span class="visually-hidden">{t('shell.accountMenu')}</span>
        {/snippet}
        {#snippet children(close)}
          <p class="hint">{t('shell.accountMenuHint')}</p>
          <ul class="menu">
            <li><a href="#/settings" onclick={close}><Settings size={20} strokeWidth={2} aria-hidden="true" />{t('shell.accountSettings')}</a></li>
            <li><a href="#/billing" onclick={close}><CreditCard size={20} strokeWidth={2} aria-hidden="true" />{t('shell.accountBilling')}</a></li>
            <li>
              <button type="button" class="menu-button" onclick={() => signOut(close)}>
                <LogOut size={20} strokeWidth={2} aria-hidden="true" />{t('shell.signOut')}
              </button>
            </li>
          </ul>
        {/snippet}
      </Popover>
    {:else}
      <a class="auth-link" href="#/sign-in"><LogIn size={20} strokeWidth={2} aria-hidden="true" />{t('shell.signIn')}</a>
      <a class="auth-link primary" href="#/sign-up">{t('shell.signUp')}</a>
    {/if}
  </div>
</header>
{#if failure}
  <div class="notice-wrap">
    <Notice tone="error" message={failure} onDismiss={() => (failure = null)} />
  </div>
{/if}

<style>
  .topbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3) var(--space-6);
    padding: var(--space-3) var(--space-6);
    border-bottom: 1px solid var(--line);
    background: var(--surface);
  }

  .brand {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    font-family: var(--font-heading);
    font-weight: 600;
    font-size: 1.25rem;
    color: var(--ink);
    text-decoration: none;
    white-space: nowrap;
  }

  .brand-mark {
    width: 28px;
    height: 28px;
    flex: none;
  }

  .main-nav {
    flex: 1 1 auto;
    min-width: 0;
  }

  .main-nav ul {
    display: flex;
    gap: var(--space-4);
    margin: 0;
    padding: 0;
    list-style: none;
    overflow-x: auto;
    white-space: nowrap;
  }

  .main-nav a {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    min-height: var(--touch-target);
    color: var(--ink);
    text-decoration: none;
    font-weight: 600;
  }

  .main-nav a:hover {
    color: var(--primary);
  }

  .controls {
    margin-left: auto;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }

  .controls :global(.trigger) {
    color: var(--ink);
  }

  .account-name {
    max-width: 12rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .auth-link {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    min-height: var(--touch-target);
    padding: var(--space-2) var(--space-3);
    color: var(--ink);
    font-weight: 600;
    text-decoration: none;
  }

  .auth-link.primary {
    border-radius: var(--radius);
    background: var(--primary);
    color: var(--primary-ink);
  }

  .option {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--touch-target);
    cursor: pointer;
  }

  .option input {
    width: 18px;
    height: 18px;
    margin: 0;
    accent-color: var(--primary);
  }

  .hint {
    margin: var(--space-2) 0 0;
    font-size: var(--font-size-small);
    color: var(--ink-muted);
  }

  .menu {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    margin: var(--space-2) 0 0;
    padding: 0;
    list-style: none;
  }

  .menu a,
  .menu-button {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    width: 100%;
    min-height: var(--touch-target);
    padding: var(--space-2) var(--space-3);
    border: 0;
    border-radius: var(--radius);
    background: transparent;
    color: var(--ink);
    font: inherit;
    text-align: left;
    text-decoration: none;
    cursor: pointer;
  }

  .menu a:hover,
  .menu-button:hover {
    background: var(--paper);
  }

  .notice-wrap {
    padding: var(--space-3) var(--space-6) 0;
  }

  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
  }

  @media (max-width: 767px) {
    .topbar {
      padding: var(--space-3) var(--space-4);
    }

    .main-nav {
      order: 3;
      flex-basis: 100%;
    }

    .main-nav ul {
      gap: var(--space-3);
    }

    .notice-wrap {
      padding: var(--space-3) var(--space-4) 0;
    }
  }
</style>
