<!-- Map overview (#/maps/:mapId): public map summary, member navigation, and an access request for signed-in users with requestable roles (24.24.6). Calls getMap, listRequestableRoles, createAccessRequest. -->
<script lang="ts">
  import { api } from '../lib/api/client';
  import type { MapModel, MapRole } from '../lib/api/generated';
  import { t } from '../lib/i18n';
  import MapSectionNav from '../lib/shell/MapSectionNav.svelte';
  import { session } from '../lib/session/session.svelte';
  import Button from '../lib/ui/Button.svelte';
  import { describeError } from '../lib/ui/errors';
  import Notice from '../lib/ui/Notice.svelte';
  import Select from '../lib/ui/Select.svelte';

  interface Props {
    params: Record<string, string>;
  }

  const { params }: Props = $props();

  let map = $state<MapModel | null>(null);
  let roles = $state<MapRole[]>([]);
  let requestedRoleId = $state('');
  let failure = $state<string | null>(null);
  let notice = $state<string | null>(null);

  const isMember = $derived(map !== null && map.role !== null);

  $effect(() => {
    const mapId = params.mapId;
    map = null;
    roles = [];
    failure = null;
    api
      .call('getMap', { params: { mapId } })
      .then((value) => {
        map = value;
      })
      .catch((error: unknown) => {
        failure = describeError(error);
      });
  });

  $effect(() => {
    if (!session.signedIn || map === null) {
      return;
    }
    api
      .call('listRequestableRoles', { params: { mapId: params.mapId } })
      .then((value) => {
        roles = value.items;
        requestedRoleId = value.items[0]?.id ?? '';
      })
      .catch((error: unknown) => {
        failure = describeError(error);
      });
  });

  async function requestAccess(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    failure = null;
    try {
      await api.call('createAccessRequest', { params: { mapId: params.mapId }, body: { requestedRoleId } });
      notice = t('map.requestSent');
    } catch (error) {
      failure = describeError(error);
    }
  }
</script>

<section aria-labelledby="overview-title">
  {#if failure}
    <Notice tone="error" message={failure} onDismiss={() => (failure = null)} />
  {/if}
  {#if notice}
    <Notice tone="success" message={notice} />
  {/if}

  {#if map}
    <h1 id="overview-title">{map.name}</h1>
    <p>{t('map.visibilityLabel')}: {map.visibility === 'public' ? t('map.visibility.public') : t('map.visibility.private')}</p>

    {#if isMember}
      <MapSectionNav mapId={map.id} current="overview" {map} />
    {:else}
      <p>{t('map.noRole')}</p>
      <p>{t('map.readOnlyNotice')}</p>
    {/if}

    {#if session.signedIn}
      {#if roles.length > 0}
        <form class="inline" onsubmit={requestAccess}>
          <Select
            id="request-role"
            label={t('map.requestRoleLabel')}
            bind:value={requestedRoleId}
            options={roles.map((role) => ({ value: role.id, label: role.name }))}
          />
          <Button type="submit">{t('map.requestAccess')}</Button>
        </form>
      {/if}
    {:else}
      <p>
        <a href="#/maps/{map.id}/guest">{t('guestSignIn.title')}</a>
      </p>
    {/if}
  {:else if !failure}
    <p>{t('map.loading')}</p>
  {/if}
</section>

<style>
  .inline {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
    align-items: flex-end;
  }
</style>
