<!-- Account settings page (#/settings): profile, username, preferences, data export, and account deletion. Calls getMe, updateMe, updateUsername, updatePreferences, exportMyData, deleteMe. -->
<script lang="ts">
  import { api } from '../lib/api/client';
  import type { Preferences } from '../lib/api/generated';
  import { t } from '../lib/i18n';
  import { preferences } from '../lib/preferences/preferences.svelte';
  import { session } from '../lib/session/session.svelte';
  import Button from '../lib/ui/Button.svelte';
  import Checkbox from '../lib/ui/Checkbox.svelte';
  import ConfirmDialog from '../lib/ui/ConfirmDialog.svelte';
  import { describeError } from '../lib/ui/errors';
  import FieldGroup from '../lib/ui/FieldGroup.svelte';
  import { formatDate } from '../lib/ui/format';
  import FormRow from '../lib/ui/FormRow.svelte';
  import Notice from '../lib/ui/Notice.svelte';
  import PageHeader from '../lib/ui/PageHeader.svelte';
  import Section from '../lib/ui/Section.svelte';
  import Select from '../lib/ui/Select.svelte';
  import TextField from '../lib/ui/TextField.svelte';

  let displayName = $state(session.me?.displayName ?? '');
  let publicProfile = $state(session.me?.profileVisibility === 'public');
  let username = $state(session.me?.username ?? '');
  let deletionMode = $state<'keep' | 'anonymise'>('keep');
  let confirmDelete = $state(false);
  let deleteOpen = $state(false);
  let failure = $state<string | null>(null);
  let notice = $state<string | null>(null);
  let guestEmail = $state('');
  let guestPassword = $state('');
  let guestUsername = $state('');

  const usernameLocked = $derived(
    session.me?.usernameChangeAvailableAt ? Date.parse(session.me.usernameChangeAvailableAt) > Date.now() : false,
  );

  const ZOOM_OPTIONS = [90, 100, 110, 125, 150].map((zoom) => ({ value: String(zoom), label: `${zoom}%` }));

  function fail(error: unknown): void {
    notice = null;
    failure = describeError(error);
  }

  async function saveProfile(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    failure = null;
    try {
      session.me = await api.call('updateMe', {
        body: {
          displayName: displayName.trim() === '' ? null : displayName.trim(),
          profileVisibility: publicProfile ? 'public' : 'private',
        },
      });
      notice = t('account.saved');
    } catch (error) {
      fail(error);
    }
  }

  async function saveUsername(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    failure = null;
    try {
      session.me = await api.call('updateUsername', { body: { username } });
      notice = t('account.saved');
    } catch (error) {
      fail(error);
    }
  }

  async function convertGuest(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    failure = null;
    try {
      session.me = await api.call('convertGuestToAccount', {
        body: { email: guestEmail.trim(), password: guestPassword, username: guestUsername },
      });
      guestPassword = '';
      notice = t('account.converted');
    } catch (error) {
      fail(error);
    }
  }

  async function setPreference(patch: Partial<Preferences>): Promise<void> {
    failure = null;
    try {
      await preferences.update(patch, true);
      notice = t('account.preferencesSaved');
    } catch (error) {
      fail(error);
    }
  }

  async function resetPreferences(): Promise<void> {
    failure = null;
    try {
      await preferences.reset(true);
      notice = t('account.preferencesSaved');
    } catch (error) {
      fail(error);
    }
  }

  async function exportData(): Promise<void> {
    failure = null;
    try {
      const data = await api.call('exportMyData');
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'waytogether-export.json';
      link.click();
      URL.revokeObjectURL(url);
      notice = t('account.exportDone');
    } catch (error) {
      fail(error);
    }
  }

  async function deleteAccount(): Promise<void> {
    failure = null;
    try {
      await api.call('deleteMe', { query: { deletionMode } });
      session.clearAccount();
      window.location.hash = '#/';
    } catch (error) {
      fail(error);
    }
  }
</script>

<PageHeader title={t('account.title')} description={t('account.intro')} />

{#if failure}
  <Notice tone="error" message={failure} onDismiss={() => (failure = null)} />
{/if}
{#if notice}
  <Notice tone="success" message={notice} onDismiss={() => (notice = null)} />
{/if}

<Section title={t('account.profile')}>
  <form onsubmit={saveProfile}>
    <TextField id="account-display-name" name="displayName" label={t('account.displayName')} maxlength={80} bind:value={displayName} />
    <Checkbox
      id="account-public"
      label={`${t('account.visibility')}: ${publicProfile ? t('account.visibility.public') : t('account.visibility.private')}`}
      bind:checked={publicProfile}
    />
    <FormRow>
      <Button type="submit">{t('account.saveProfile')}</Button>
    </FormRow>
  </form>
</Section>

<Section title={t('account.username')} description={t('account.usernameHint')}>
  {#if usernameLocked && session.me?.usernameChangeAvailableAt}
    <p class="hint">{t('account.usernameChangeAt', { date: formatDate(session.me.usernameChangeAvailableAt) })}</p>
  {/if}
  <form onsubmit={saveUsername}>
    <TextField
      id="account-username"
      name="username"
      label={t('common.usernameLabel')}
      required
      disabled={usernameLocked}
      bind:value={username}
    />
    <FormRow>
      <Button type="submit" disabled={usernameLocked}>{t('account.saveUsername')}</Button>
    </FormRow>
  </form>
</Section>

{#if session.me?.isGuest}
  <Section title={t('account.convertTitle')} description={t('account.convertIntro')}>
    <form onsubmit={convertGuest}>
      <TextField id="guest-email" name="guestEmail" type="email" label={t('common.emailLabel')} required maxlength={254} autocomplete="email" bind:value={guestEmail} />
      <TextField
        id="guest-password"
        name="guestPassword"
        type="password"
        label={t('common.passwordLabel')}
        required
        maxlength={256}
        autocomplete="new-password"
        bind:value={guestPassword}
      />
      <TextField
        id="guest-username"
        name="guestUsername"
        label={t('common.usernameLabel')}
        required
        bind:value={guestUsername}
      />
      <FormRow>
        <Button type="submit">{t('account.convertSubmit')}</Button>
      </FormRow>
    </form>
  </Section>
{/if}

<Section title={t('account.preferences')} description={t('account.preferencesLocal')}>
  <div class="grid">
    <Select
      id="pref-zoom"
      label={t('prefs.zoom')}
      value={String(preferences.current.zoomPercent)}
      options={ZOOM_OPTIONS}
      onchange={(value) => setPreference({ zoomPercent: Number(value) as Preferences['zoomPercent'] })}
    />
    <Select
      id="pref-text-size"
      label={t('prefs.textSize')}
      value={preferences.current.textSize}
      options={[
        { value: 'small', label: t('prefs.textSize.small') },
        { value: 'default', label: t('prefs.textSize.default') },
        { value: 'large', label: t('prefs.textSize.large') },
      ]}
      onchange={(value) => setPreference({ textSize: value as Preferences['textSize'] })}
    />
    <Select
      id="pref-density"
      label={t('prefs.density')}
      value={preferences.current.density}
      options={[
        { value: 'comfortable', label: t('prefs.density.comfortable') },
        { value: 'compact', label: t('prefs.density.compact') },
      ]}
      onchange={(value) => setPreference({ density: value as Preferences['density'] })}
    />
    <Select
      id="pref-motion"
      label={t('prefs.reducedMotion')}
      value={preferences.current.reducedMotion}
      options={[
        { value: 'system', label: t('prefs.motion.system') },
        { value: 'on', label: t('prefs.motion.on') },
        { value: 'off', label: t('prefs.motion.off') },
      ]}
      onchange={(value) => setPreference({ reducedMotion: value as Preferences['reducedMotion'] })}
    />
    <Select
      id="pref-focus"
      label={t('prefs.focusRing')}
      value={preferences.current.focusRing}
      options={[
        { value: 'default', label: t('prefs.focus.default') },
        { value: 'thick', label: t('prefs.focus.thick') },
      ]}
      onchange={(value) => setPreference({ focusRing: value as Preferences['focusRing'] })}
    />
    <Select
      id="pref-units"
      label={t('prefs.units')}
      value={preferences.current.units}
      options={[
        { value: 'metric', label: t('prefs.units.metric') },
        { value: 'imperial', label: t('prefs.units.imperial') },
      ]}
      onchange={(value) => setPreference({ units: value as Preferences['units'] })}
    />
    <Select
      id="pref-time"
      label={t('prefs.timeFormat')}
      value={preferences.current.timeFormat}
      options={[
        { value: '24h', label: t('prefs.time.24h') },
        { value: '12h', label: t('prefs.time.12h') },
      ]}
      onchange={(value) => setPreference({ timeFormat: value as Preferences['timeFormat'] })}
    />
  </div>
  <Checkbox
    id="pref-contrast"
    label={t('prefs.highContrast')}
    checked={preferences.current.highContrast}
    onchange={(checked) => setPreference({ highContrast: checked })}
  />
  <FormRow align="start">
    <Button variant="secondary" onclick={resetPreferences}>{t('account.resetAll')}</Button>
  </FormRow>
</Section>

<Section title={t('account.billing')} description={t('account.billingIntro')}>
  <FormRow align="start">
    <a class="link-button link-button-quiet" href="#/billing">{t('account.billingLink')}</a>
  </FormRow>
</Section>

<Section title={t('account.export')}>
  <FormRow align="start">
    <Button variant="secondary" onclick={exportData}>{t('account.export')}</Button>
  </FormRow>
</Section>

<Section title={t('account.delete')} description={t('account.deleteIntro')}>
  <FieldGroup legend={t('account.deleteIntro')}>
    <label class="option">
      <input type="radio" name="deletionMode" value="keep" checked={deletionMode === 'keep'} onchange={() => (deletionMode = 'keep')} />
      <span>{t('account.deleteKeep')}</span>
    </label>
    <label class="option">
      <input
        type="radio"
        name="deletionMode"
        value="anonymise"
        checked={deletionMode === 'anonymise'}
        onchange={() => (deletionMode = 'anonymise')}
      />
      <span>{t('account.deleteAnonymise')}</span>
    </label>
  </FieldGroup>
  <Checkbox id="confirm-delete" label={t('account.deleteConfirm')} bind:checked={confirmDelete} />
  <FormRow align="start">
    <Button variant="danger" disabled={!confirmDelete} onclick={() => (deleteOpen = true)}>{t('account.delete')}</Button>
  </FormRow>
</Section>

<ConfirmDialog
  bind:open={deleteOpen}
  title={t('account.delete')}
  message={t('account.deleteConfirm')}
  confirmLabel={t('account.delete')}
  danger
  onConfirm={deleteAccount}
/>

<style>
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(14rem, 1fr));
    gap: var(--space-2) var(--space-4);
  }

  .hint {
    color: var(--ink-muted);
    font-size: var(--font-size-small);
  }

  .option {
    display: inline-flex;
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
</style>
