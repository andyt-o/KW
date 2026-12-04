<!-- Maps list (#/maps): maps the account owns or belongs to, with the create-map form. Calls listMaps and createMap. -->
<script lang="ts">
  import { api } from '../lib/api/client';
  import type { MapModel, NextCursor } from '../lib/api/generated';
  import { t } from '../lib/i18n';
  import Button from '../lib/ui/Button.svelte';
  import { describeError } from '../lib/ui/errors';
  import { formatDate } from '../lib/ui/format';
  import Notice from '../lib/ui/Notice.svelte';
  import Select from '../lib/ui/Select.svelte';
  import { session } from '../lib/session/session.svelte';

  let maps = $state<MapModel[]>([]);
  let cursor = $state<NextCursor>(null);
  let loaded = $state(false);
  let failure = $state<string | null>(null);
  let name = $state('');
  let visibility = $state<'private' | 'public'>('private');
  let theme = $state<'notebook' | 'professional'>('notebook');
  let creating = $state(false);

  async function load(next: NextCursor): Promise<void> {
    failure = null;
    try {
      const page = await api.call('listMaps', { query: { view: 'all', cursor: next ?? undefined } });
      maps = next === null ? page.items : [...maps, ...page.items];
      cursor = page.nextCursor;
    } catch (error) {
      failure = describeError(error);
    } finally {
      loaded = true;
    }
  }

  $effect(() => {
    if (session.signedIn) {
      void load(null);
    }
  });

  async function create(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    creating = true;
    failure = null;
    try {
      const map = await api.call('createMap', { body: { name, visibility, defaultTheme: theme } });
      window.location.hash = `#/maps/${map.id}/plan`;
    } catch (error) {
      failure = describeError(error);
    } finally {
      creating = false;
    }
  }
</script>

<section aria-labelledby="maps-title">
  <h1 id="maps-title">{t('maps.title')}</h1>
  <p>{t('maps.intro')}</p>

  {#if failure}
    <Notice tone="error" message={failure} onDismiss={() => (failure = null)} />
  {/if}

  <h2>{t('maps.createTitle')}</h2>
  <form class="inline" onsubmit={create}>
    <label>
      {t('maps.nameLabel')}
      <input name="name" required maxlength="120" bind:value={name} />
    </label>
    <Select
      id="map-visibility"
      label={t('maps.visibilityField')}
      value={visibility}
      options={[
        { value: 'private', label: t('map.visibility.private') },
        { value: 'public', label: t('map.visibility.public') },
      ]}
      onchange={(next) => (visibility = next === 'public' ? 'public' : 'private')}
    />
    <Select
      id="map-theme"
      label={t('maps.themeField')}
      value={theme}
      options={[
        { value: 'notebook', label: t('shell.theme.notebook') },
        { value: 'professional', label: t('shell.theme.professional') },
      ]}
      onchange={(next) => (theme = next === 'professional' ? 'professional' : 'notebook')}
    />
    <Button type="submit" disabled={creating}>{t('maps.createSubmit')}</Button>
  </form>

  <h2>{t('maps.all')}</h2>
  {#if loaded && maps.length === 0}
    <p>{t('maps.empty')}</p>
  {/if}
  <ul class="map-list">
    {#each maps as map (map.id)}
      <li>
        <a href="#/maps/{map.id}/plan">{map.name}</a>
        <span class="meta">
          {map.ownerUserId === session.me?.id ? t('maps.ownedBy') : (map.role ? t('maps.roleLabel', { role: map.role.name }) : t('maps.noRoleLabel'))}
          ·
          {map.lastAccessedAt ? t('maps.lastOpened', { date: formatDate(map.lastAccessedAt) }) : t('maps.neverOpened')}
        </span>
      </li>
    {/each}
  </ul>
  {#if cursor}
    <button type="button" class="button button-quiet" onclick={() => load(cursor)}>{t('common.loadMore')}</button>
  {/if}
</section>

<style>
  .inline {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
    align-items: flex-end;
  }

  label {
    display: grid;
    gap: var(--space-1);
  }

  input {
    font: inherit;
    min-height: 44px;
    padding: var(--space-2);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--ink);
  }

  .map-list {
    list-style: none;
    padding: 0;
  }

  .map-list li {
    padding: var(--space-3) 0;
    border-bottom: 1px solid var(--line);
  }

  .meta {
    display: block;
    color: var(--ink-muted);
    font-size: var(--font-size-small);
  }
</style>
