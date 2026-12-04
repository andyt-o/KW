<!-- Members page (#/maps/:mapId/members): members, invitations, join and access requests. Guests see no invite or grant controls; grants need canModerate. Calls getMap, listMembers, listMapRoles, listInvitations, createInvitation, revokeInvitation, listJoinRequests, approve/declineJoinRequest, listAccessRequests, approve/declineAccessRequest, updateMemberRole, removeMember. -->
<script lang="ts">
  import Users from 'lucide-svelte/icons/users';
  import { api } from '../lib/api/client';
  import type { AccessRequest, CreatedInvitation, Invitation, JoinRequest, MapModel, MapRole, Member } from '../lib/api/generated';
  import { t } from '../lib/i18n';
  import { canDo } from '../lib/maps/permissions';
  import { session } from '../lib/session/session.svelte';
  import Badge from '../lib/ui/Badge.svelte';
  import Button from '../lib/ui/Button.svelte';
  import DateTimeField from '../lib/ui/DateTimeField.svelte';
  import EmptyState from '../lib/ui/EmptyState.svelte';
  import { describeError } from '../lib/ui/errors';
  import { formatDate } from '../lib/ui/format';
  import Notice from '../lib/ui/Notice.svelte';
  import PageHeader from '../lib/ui/PageHeader.svelte';
  import Section from '../lib/ui/Section.svelte';
  import Select from '../lib/ui/Select.svelte';

  interface Props {
    params: Record<string, string>;
  }

  const { params }: Props = $props();

  const INVITE_KINDS = ['single_use', 'open', 'view_only'] as const;
  type InviteKind = (typeof INVITE_KINDS)[number];

  function isInviteKind(value: string): value is InviteKind {
    return (INVITE_KINDS as readonly string[]).includes(value);
  }

  const DEFAULT_INVITE_DAYS = 7;
  const MS_PER_DAY = 24 * 60 * 60 * 1000;

  let map = $state<MapModel | null>(null);
  let members = $state<Member[]>([]);
  let roles = $state<MapRole[]>([]);
  let invitations = $state<Invitation[]>([]);
  let joinRequests = $state<JoinRequest[]>([]);
  let accessRequests = $state<AccessRequest[]>([]);
  let failure = $state<string | null>(null);
  let notice = $state<string | null>(null);
  let created = $state<CreatedInvitation | null>(null);

  let kind = $state<InviteKind>('single_use');
  let roleId = $state('');
  let expiresAt = $state<string | null>(new Date(Date.now() + DEFAULT_INVITE_DAYS * MS_PER_DAY).toISOString());
  let expiresError = $state<string | null>(null);

  const canInvite = $derived(map !== null && session.signedIn && canDo(map, session.me, 'canInvite'));
  const canModerate = $derived(map !== null && session.signedIn && canDo(map, session.me, 'canModerate'));
  const canRemove = $derived(map !== null && canDo(map, session.me, 'canRemoveMembers'));

  const roleOptions = $derived(roles.map((role) => ({ value: role.id, label: role.name })));
  const inviteRoleOptions = $derived([{ value: '', label: t('members.inviteRoleDefault') }, ...roleOptions]);
  const inviteKindOptions = INVITE_KINDS.map((option) => ({ value: option, label: t(`invite.kind.${option}`) }));

  $effect(() => {
    const mapId = params.mapId;
    failure = null;
    api
      .call('getMap', { params: { mapId } })
      .then(async (loaded) => {
        map = loaded;
        await refresh(mapId);
      })
      .catch((error: unknown) => {
        failure = describeError(error);
      });
  });

  async function refresh(mapId: string): Promise<void> {
    const memberPage = await api.call('listMembers', { params: { mapId }, query: { limit: 100 } });
    members = memberPage.items;
    roles = (await api.call('listMapRoles', { params: { mapId } })).items;
    if (canInvite) {
      const [inviteList, joins, access] = await Promise.all([
        api.call('listInvitations', { params: { mapId }, query: { limit: 100 } }),
        api.call('listJoinRequests', { params: { mapId }, query: { limit: 100 } }),
        api.call('listAccessRequests', { params: { mapId }, query: { limit: 100 } }),
      ]);
      invitations = inviteList.items;
      joinRequests = joins.items;
      accessRequests = access.items;
    }
  }

  async function mutate(action: () => Promise<unknown>): Promise<void> {
    failure = null;
    try {
      await action();
    } catch (error) {
      failure = describeError(error);
    }
    try {
      await refresh(params.mapId);
    } catch (error) {
      failure = describeError(error);
    }
  }

  function createInvitation(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (expiresAt === null || new Date(expiresAt).getTime() <= Date.now()) {
      expiresError = t('members.inviteExpiresInvalid');
      return Promise.resolve();
    }
    expiresError = null;
    const expiresIso = expiresAt;
    return mutate(async () => {
      created = await api.call('createInvitation', {
        params: { mapId: params.mapId },
        body: { kind, roleId: roleId === '' ? undefined : roleId, expiresAt: expiresIso },
      });
    });
  }

  function revoke(invitationId: string): Promise<void> {
    return mutate(() => api.call('revokeInvitation', { params: { mapId: params.mapId, invitationId } }));
  }

  function decideJoin(joinRequestId: string, approve: boolean): Promise<void> {
    return mutate(() =>
      approve
        ? api.call('approveJoinRequest', { params: { mapId: params.mapId, joinRequestId } })
        : api.call('declineJoinRequest', { params: { mapId: params.mapId, joinRequestId } }),
    );
  }

  function decideAccess(accessRequestId: string, approve: boolean): Promise<void> {
    return mutate(() =>
      approve
        ? api.call('approveAccessRequest', { params: { mapId: params.mapId, accessRequestId } })
        : api.call('declineAccessRequest', { params: { mapId: params.mapId, accessRequestId } }),
    );
  }

  function changeRole(userId: string, nextRoleId: string): Promise<void> {
    return mutate(() => api.call('updateMemberRole', { params: { mapId: params.mapId, userId }, body: { roleId: nextRoleId } }));
  }

  function removeMember(userId: string): Promise<void> {
    return mutate(() => api.call('removeMember', { params: { mapId: params.mapId, userId } }));
  }

  async function copyInviteLink(url: string): Promise<void> {
    failure = null;
    try {
      await navigator.clipboard.writeText(url);
      notice = t('members.inviteCopied');
    } catch (error) {
      failure = describeError(error);
    }
  }
</script>

<PageHeader title={t('members.title')} description={t('members.intro')} />

{#if failure}
  <Notice tone="error" message={failure} onDismiss={() => (failure = null)} />
{/if}
{#if notice}
  <Notice tone="success" message={notice} onDismiss={() => (notice = null)} />
{/if}

<Section title={t('members.list')}>
  {#if members.length === 0}
    <EmptyState message={t('common.noItems')} icon={Users} />
  {:else}
    <ul class="rows">
      {#each members as member (member.userId)}
        <li class="row">
          <div class="who">
            <span class="name">{member.label}</span>
            <Badge>{member.kind === 'guest' ? t('members.guest') : t('members.account')}</Badge>
          </div>
          <div class="role">
            {#if canModerate && member.userId !== map?.ownerUserId}
              <Select
                id="member-role-{member.userId}"
                label={t('members.roleChange', { name: member.label })}
                value={member.role.id}
                options={roleOptions}
                onchange={(value) => void changeRole(member.userId, value)}
              />
            {:else}
              <Badge tone={member.userId === map?.ownerUserId ? 'primary' : 'neutral'}>{member.role.name}</Badge>
              {#if member.userId === map?.ownerUserId}
                <span class="meta">{t('members.roleLocked')}</span>
              {/if}
            {/if}
          </div>
          {#if canRemove && member.userId !== map?.ownerUserId}
            <Button variant="quiet" onclick={() => removeMember(member.userId)}>
              {t('members.remove', { name: member.label })}
            </Button>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
  {#if map && !canModerate && session.signedIn}
    <p class="meta">{t('members.roleNeedsModerator')}</p>
  {/if}
</Section>

{#if canInvite}
  <Section title={t('members.invitations')}>
    <form class="invite-form" onsubmit={createInvitation}>
      <Select
        id="invite-kind"
        label={t('members.inviteKind')}
        value={kind}
        options={inviteKindOptions}
        onchange={(value) => {
          if (isInviteKind(value)) {
            kind = value;
          }
        }}
      />
      {#if canModerate}
        <Select id="invite-role" label={t('members.inviteRole')} value={roleId} options={inviteRoleOptions} onchange={(value) => (roleId = value)} />
      {:else}
        <p class="meta">{t('members.inviteViewerOnly')}</p>
      {/if}
      <DateTimeField id="invite-expires" label={t('members.inviteExpires')} bind:value={expiresAt} error={expiresError ?? undefined} />
      <Button type="submit">
        {t('members.inviteCreate')}
      </Button>
    </form>

    {#if created}
      <label class="link-field">
        {t('members.inviteLink')}
        <input class="link-input" readonly value={created.url} onfocus={(event) => event.currentTarget.select()} />
      </label>
      <Button variant="secondary" onclick={() => copyInviteLink(created?.url ?? '')}>
        {t('members.inviteCopy')}
      </Button>
    {/if}

    {#if invitations.length === 0}
      <EmptyState message={t('members.empty')} />
    {:else}
      <ul class="rows">
        {#each invitations as invitation (invitation.id)}
          <li class="row">
            <div class="who">
              <Badge>{t(`invite.kind.${invitation.kind}`)}</Badge>
              <Badge>{invitation.role.name}</Badge>
            </div>
            <span class="meta">{t('common.expires', { date: formatDate(invitation.expiresAt) })}</span>
            <Button variant="quiet" onclick={() => revoke(invitation.id)}>
              {t('members.inviteRevoke', { id: invitation.id })}
            </Button>
          </li>
        {/each}
      </ul>
    {/if}
  </Section>

  <Section title={t('members.joinRequests')}>
    {#if joinRequests.length === 0}
      <EmptyState message={t('members.noRequests')} />
    {:else}
      <ul class="rows">
        {#each joinRequests as request (request.id)}
          <li class="row">
            <span class="name">{request.label}</span>
            <Button onclick={() => decideJoin(request.id, true)}>
              {t('common.approve')}
            </Button>
            <Button variant="quiet" onclick={() => decideJoin(request.id, false)}>
              {t('common.decline')}
            </Button>
          </li>
        {/each}
      </ul>
    {/if}
  </Section>

  <Section title={t('members.accessRequests')}>
    {#if accessRequests.length === 0}
      <EmptyState message={t('members.noRequests')} />
    {:else}
      <ul class="rows">
        {#each accessRequests as request (request.id)}
          <li class="row">
            <div class="who">
              <span class="name">{t('members.requestFor', { name: request.label })}</span>
              <Badge tone="primary">{t('members.requestRole', { role: request.requestedRole.name })}</Badge>
            </div>
            {#if canModerate}
              <Button onclick={() => decideAccess(request.id, true)}>
                {t('common.approve')}
              </Button>
            {:else}
              <span class="meta">{t('members.approveNeedsModerator')}</span>
            {/if}
            <Button variant="quiet" onclick={() => decideAccess(request.id, false)}>
              {t('common.decline')}
            </Button>
          </li>
        {/each}
      </ul>
    {/if}
  </Section>
{/if}

<style>
  .rows {
    display: grid;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-2) 0;
    border-bottom: 1px solid var(--line);
  }

  .who,
  .role {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }

  .name {
    font-weight: 600;
  }

  .invite-form {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
    align-items: flex-end;
  }

  .link-field {
    display: grid;
    gap: var(--space-1);
    margin-bottom: var(--space-4);
  }

  .link-input {
    min-height: var(--touch-target);
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--ink);
    font: inherit;
  }

  .meta {
    margin: 0;
    color: var(--ink-muted);
    font-size: var(--font-size-small);
  }
</style>
