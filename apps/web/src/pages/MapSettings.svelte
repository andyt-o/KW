<!-- Map settings page (#/maps/:mapId/settings): name, visibility, theme, chat window, and deletion to trash. Saving needs the moderator permission; deleting needs the owner. Calls getMap, updateMap, deleteMap. -->
<script lang="ts">
  import { api } from '../lib/api/client';
  import type { MapModel, UpdateMapRequest } from '../lib/api/generated';
  import { t } from '../lib/i18n';
  import { canDo, isOwner } from '../lib/maps/permissions';
  import { session } from '../lib/session/session.svelte';
  import Button from '../lib/ui/Button.svelte';
  import ConfirmDialog from '../lib/ui/ConfirmDialog.svelte';
  import { describeError } from '../lib/ui/errors';
  import { formatBytes } from '../lib/ui/format';
  import FormRow from '../lib/ui/FormRow.svelte';
  import Notice from '../lib/ui/Notice.svelte';
  import PageHeader from '../lib/ui/PageHeader.svelte';
  import Section from '../lib/ui/Section.svelte';
  import Select from '../lib/ui/Select.svelte';
  import Spinner from '../lib/ui/Spinner.svelte';
  import TextField from '../lib/ui/TextField.svelte';

  interface Props {
    params: Record<string, string>;
  }

  const { params }: Props = $props();

  let map = $state<MapModel | null>(null);
  let name = $state('');
  let visibility = $state<'private' | 'public'>('private');
  let theme = $state<'notebook' | 'professional'>('notebook');
  let chatWindowDays = $state('');
  let chatMessageCount = $state('');
  let failure = $state<string | null>(null);
  let notice = $state<string | null>(null);
  let busy = $state(false);
  let deleteOpen = $state(false);

  const canModerate = $derived(map !== null && canDo(map, session.me, 'canModerate'));
  const owner = $derived(map !== null && isOwner(map, session.me));

  $effect(() => {
    const mapId = params.mapId;
    failure = null;
    api
      .call('getMap', { params: { mapId } })
      .then((loaded) => {
        map = loaded;
        name = loaded.name;
        visibility = loaded.visibility;
        theme = loaded.defaultTheme;
        chatWindowDays = loaded.chatWindowDays?.toString() ?? '';
        chatMessageCount = loaded.chatMessageCount?.toString() ?? '';
      })
      .catch((error: unknown) => {
        failure = describeError(error);
      });
  });

  function optionalNumber(value: string): number | null {
    return value.trim() === '' ? null : Number(value);
  }

  async function save(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (map === null) {
      return;
    }
    busy = true;
    failure = null;
    const body: UpdateMapRequest = {
      name,
      visibility,
      defaultTheme: theme,
      chatWindowDays: optionalNumber(chatWindowDays),
      chatMessageCount: optionalNumber(chatMessageCount),
    };
    try {
      map = await api.call('updateMap', { params: { mapId: params.mapId }, body });
      notice = t('settingsMap.saved');
    } catch (error) {
      failure = describeError(error);
    } finally {
      busy = false;
    }
  }

  async function remove(): Promise<void> {
    failure = null;
    try {
      await api.call('deleteMap', { params: { mapId: params.mapId } });
      window.location.hash = '#/maps';
    } catch (error) {
      failure = describeError(error);
    }
  }
</script>

<PageHeader title={t('settingsMap.title')} description={t('settingsMap.intro')} />

{#if failure}
  <Notice tone="error" message={failure} onDismiss={() => (failure = null)} />
{/if}
{#if notice}
  <Notice tone="success" message={notice} onDismiss={() => (notice = null)} />
{/if}

{#if map}
  {#if !canModerate}
    <Notice tone="info" message={t('settingsMap.noAccess')} />
  {/if}
  <p class="meta">{t('map.storage', { used: formatBytes(map.storageBytesUsed ?? 0), quota: formatBytes(map.storageQuotaBytes ?? 0) })}</p>

  <Section title={t('settingsMap.title')}>
    <form onsubmit={save}>
      <TextField id="map-name" name="name" label={t('settingsMap.name')} required maxlength={120} disabled={!canModerate} bind:value={name} />
      <Select
        id="map-visibility"
        name="visibility"
        label={t('maps.visibilityField')}
        disabled={!canModerate}
        bind:value={visibility}
        options={[
          { value: 'private', label: t('map.visibility.private') },
          { value: 'public', label: t('map.visibility.public') },
        ]}
      />
      <Select
        id="map-theme"
        name="theme"
        label={t('settingsMap.theme')}
        disabled={!canModerate}
        bind:value={theme}
        options={[
          { value: 'notebook', label: t('shell.theme.notebook') },
          { value: 'professional', label: t('shell.theme.professional') },
        ]}
      />
      <TextField
        id="map-chat-window"
        name="chatWindowDays"
        label={t('settingsMap.chatWindow')}
        inputmode="numeric"
        min={1}
        disabled={!canModerate}
        bind:value={chatWindowDays}
      />
      <TextField
        id="map-chat-count"
        name="chatMessageCount"
        label={t('settingsMap.chatCount')}
        inputmode="numeric"
        min={1}
        disabled={!canModerate}
        bind:value={chatMessageCount}
      />
      {#if canModerate}
        <FormRow>
          <Button type="submit" loading={busy}>{t('settingsMap.save')}</Button>
        </FormRow>
      {/if}
    </form>
  </Section>

  {#if owner}
    <Section title={t('common.delete')} description={t('settingsMap.delete')}>
      <FormRow align="start">
        <Button variant="danger" onclick={() => (deleteOpen = true)}>{t('settingsMap.delete')}</Button>
      </FormRow>
    </Section>
    <ConfirmDialog
      bind:open={deleteOpen}
      title={t('settingsMap.delete')}
      message={t('settingsMap.deleteConfirm')}
      confirmLabel={t('settingsMap.delete')}
      danger
      onConfirm={remove}
    />
  {:else}
    <p class="meta">{t('settingsMap.ownerOnlyDelete')}</p>
  {/if}
{:else if !failure}
  <Spinner label={t('map.loading')} />
{/if}

<style>
  .meta {
    color: var(--ink-muted);
    font-size: var(--font-size-small);
  }
</style>
