<!-- Roles page (#/maps/:mapId/roles): list, create, rename, change permission flags, and delete map roles. Calls getMap, listMapRoles, createMapRole, updateMapRole, deleteMapRole. -->
<script lang="ts">
  import Plus from 'lucide-svelte/icons/plus';
  import Save from 'lucide-svelte/icons/save';
  import Trash2 from 'lucide-svelte/icons/trash-2';
  import { api } from '../lib/api/client';
  import type { MapModel, MapPermissions, MapRole } from '../lib/api/generated';
  import { t } from '../lib/i18n';
  import { isOwner, NO_PERMISSIONS, PERMISSION_GROUPS } from '../lib/maps/permissions';
  import MapSectionNav from '../lib/shell/MapSectionNav.svelte';
  import { session } from '../lib/session/session.svelte';
  import Button from '../lib/ui/Button.svelte';
  import Card from '../lib/ui/Card.svelte';
  import Checkbox from '../lib/ui/Checkbox.svelte';
  import ConfirmDialog from '../lib/ui/ConfirmDialog.svelte';
  import { describeError } from '../lib/ui/errors';
  import FieldGroup from '../lib/ui/FieldGroup.svelte';
  import FormRow from '../lib/ui/FormRow.svelte';
  import IconButton from '../lib/ui/IconButton.svelte';
  import Notice from '../lib/ui/Notice.svelte';
  import PageHeader from '../lib/ui/PageHeader.svelte';
  import Section from '../lib/ui/Section.svelte';
  import Spinner from '../lib/ui/Spinner.svelte';
  import TextField from '../lib/ui/TextField.svelte';

  interface Props {
    params: Record<string, string>;
  }

  interface RoleDraft {
    name: string;
    permissions: MapPermissions;
  }

  const { params }: Props = $props();

  let map = $state<MapModel | null>(null);
  let roles = $state<MapRole[]>([]);
  let drafts = $state<Record<string, RoleDraft>>({});
  let newName = $state('');
  let newPermissions = $state<MapPermissions>({ ...NO_PERMISSIONS, canView: true });
  let failure = $state<string | null>(null);
  let status = $state<string | null>(null);
  let deleteTarget = $state<MapRole | null>(null);
  let deleteOpen = $state(false);

  const owner = $derived(map !== null && isOwner(map, session.me));

  $effect(() => {
    const mapId = params.mapId;
    failure = null;
    Promise.all([api.call('getMap', { params: { mapId } }), api.call('listMapRoles', { params: { mapId } })])
      .then(([loadedMap, roleList]) => {
        map = loadedMap;
        setRoles(roleList.items);
      })
      .catch((error: unknown) => {
        failure = describeError(error);
      });
  });

  function setRoles(next: MapRole[]): void {
    roles = next;
    drafts = Object.fromEntries(next.map((role) => [role.id, { name: role.name, permissions: { ...role.permissions } }]));
  }

  async function createRole(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    failure = null;
    status = null;
    try {
      const created = await api.call('createMapRole', {
        params: { mapId: params.mapId },
        body: { name: newName.trim(), permissions: newPermissions },
      });
      setRoles([...roles, created]);
      newName = '';
      newPermissions = { ...NO_PERMISSIONS, canView: true };
      status = t('roles.created');
    } catch (error) {
      failure = describeError(error);
    }
  }

  async function saveRole(role: MapRole): Promise<void> {
    const draft = drafts[role.id];
    if (!draft) {
      return;
    }
    failure = null;
    status = null;
    try {
      const updated = await api.call('updateMapRole', {
        params: { mapId: params.mapId, roleId: role.id },
        body: { name: draft.name.trim(), permissions: draft.permissions },
      });
      setRoles(roles.map((candidate) => (candidate.id === updated.id ? updated : candidate)));
      status = t('roles.saved');
    } catch (error) {
      failure = describeError(error);
    }
  }

  async function deleteRole(role: MapRole): Promise<void> {
    failure = null;
    status = null;
    try {
      await api.call('deleteMapRole', { params: { mapId: params.mapId, roleId: role.id } });
      setRoles(roles.filter((candidate) => candidate.id !== role.id));
      status = t('roles.deleted');
    } catch (error) {
      failure = describeError(error);
    }
  }
</script>

<PageHeader title={t('roles.title')} description={t('roles.intro')} />
{#if map}
  <MapSectionNav mapId={params.mapId} current="roles" {map} />
{/if}

{#if failure}
  <Notice tone="error" message={failure} onDismiss={() => (failure = null)} />
{/if}
{#if status}
  <Notice tone="success" message={status} onDismiss={() => (status = null)} />
{/if}
{#if map !== null && !owner}
  <Notice tone="info" message={t('roles.ownerOnly')} />
{/if}

{#if map === null && !failure}
  <Spinner />
{:else if map !== null}
  <Section title={t('roles.listTitle')}>
    {#if roles.length === 0}
      <p class="meta">{t('roles.empty')}</p>
    {:else}
      {#each roles as role (role.id)}
        {@const draft = drafts[role.id]}
        {#if draft}
          <Card>
            <form
              class="role-form"
              onsubmit={(event) => {
                event.preventDefault();
                void saveRole(role);
              }}
            >
              <TextField id="role-{role.id}-name" label={t('roles.nameLabel')} required maxlength={60} disabled={!owner} bind:value={draft.name} />
              <FieldGroup legend={t('roles.permissionsLegend')}>
                {#each PERMISSION_GROUPS as group (group.area)}
                  <FieldGroup legend={t(group.area)}>
                    {#each group.flags as flag (flag.key)}
                      <Checkbox
                        id="role-{role.id}-{flag.key}"
                        label={t(flag.label)}
                        disabled={!owner}
                        bind:checked={draft.permissions[flag.key]}
                      />
                    {/each}
                  </FieldGroup>
                {/each}
              </FieldGroup>
              {#if owner}
                <FormRow>
                  <Button type="submit" variant="secondary">
                    <Save size={20} strokeWidth={2} aria-hidden="true" />
                      {t('common.save')}
                  </Button>
                  <IconButton
                    label={t('roles.delete', { name: role.name })}
                    icon={Trash2}
                    danger
                    onclick={() => {
                      deleteTarget = role;
                      deleteOpen = true;
                    }}
                  />
                </FormRow>
              {/if}
            </form>
          </Card>
        {/if}
      {/each}
    {/if}
  </Section>

  {#if owner}
    <Section title={t('roles.createTitle')}>
      <form class="role-form" onsubmit={createRole}>
        <TextField id="new-role-name" label={t('roles.nameLabel')} required maxlength={60} bind:value={newName} />
        <FieldGroup legend={t('roles.permissionsLegend')}>
          {#each PERMISSION_GROUPS as group (group.area)}
            <FieldGroup legend={t(group.area)}>
              {#each group.flags as flag (flag.key)}
                <Checkbox id="new-role-{flag.key}" label={t(flag.label)} bind:checked={newPermissions[flag.key]} />
              {/each}
            </FieldGroup>
          {/each}
        </FieldGroup>
        <FormRow>
          <Button type="submit">
            <Plus size={20} strokeWidth={2} aria-hidden="true" />
              {t('roles.createSubmit')}
          </Button>
        </FormRow>
      </form>
    </Section>
  {/if}
{/if}

<ConfirmDialog
  bind:open={deleteOpen}
  title={t('roles.delete', { name: deleteTarget?.name ?? '' })}
  message={t('roles.deleteConfirm', { name: deleteTarget?.name ?? '' })}
  confirmLabel={t('common.delete')}
  danger
  onConfirm={() => {
    if (deleteTarget) {
      void deleteRole(deleteTarget);
    }
  }}
/>

<style>
  .role-form {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .meta {
    color: var(--ink-muted);
  }
</style>
