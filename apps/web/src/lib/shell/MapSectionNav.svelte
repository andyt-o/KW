<!-- Section links for a map's pages with a Lucide icon per section, filtered by the member's permissions. The current section has aria-current. Used by the member map pages under #/maps/:mapId. -->
<script lang="ts">
  import LayoutDashboard from 'lucide-svelte/icons/layout-dashboard';
  import MessageCircle from 'lucide-svelte/icons/message-circle';
  import Map from 'lucide-svelte/icons/map';
  import NotebookPen from 'lucide-svelte/icons/notebook-pen';
  import Route from 'lucide-svelte/icons/route';
  import ScrollText from 'lucide-svelte/icons/scroll-text';
  import Settings from 'lucide-svelte/icons/settings';
  import ShieldCheck from 'lucide-svelte/icons/shield-check';
  import Trash2 from 'lucide-svelte/icons/trash-2';
  import Users from 'lucide-svelte/icons/users';
  import Vote from 'lucide-svelte/icons/vote';
  import type { MapModel } from '../api/generated';
  import { t } from '../i18n';
  import { session } from '../session/session.svelte';
  import type { IconComponent } from '../ui/icon-types';
  import { type MapSection, visibleSections } from './map-sections';

  interface Props {
    mapId: string;
    current: MapSection;
    map?: MapModel | null;
  }

  const { mapId, current, map = null }: Props = $props();

  const ICONS: Record<MapSection, IconComponent> = {
    overview: LayoutDashboard,
    plan: NotebookPen,
    map: Map,
    routes: Route,
    polls: Vote,
    chat: MessageCircle,
    members: Users,
    roles: ShieldCheck,
    trash: Trash2,
    audit: ScrollText,
    settings: Settings,
  };

  const sections = $derived(visibleSections(map, session.me));
</script>

<nav class="map-nav" aria-label={t('map.nav.label')}>
  <ul>
    {#each sections as section (section.name)}
      {@const Icon = ICONS[section.name]}
      <li>
        <a
          href={`#/maps/${encodeURIComponent(mapId)}${section.path}`}
          aria-current={current === section.name ? 'page' : undefined}
          class:current={current === section.name}
        >
          <Icon size={24} strokeWidth={2} aria-hidden="true" />
          <span>{t(section.label)}</span>
        </a>
      </li>
    {/each}
  </ul>
</nav>

<style>
  ul {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    list-style: none;
    margin: 0 0 var(--space-6);
    padding: 0;
  }

  a {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--touch-target);
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--ink);
    text-decoration: none;
  }

  a.current {
    background: var(--primary);
    border-color: var(--primary);
    color: var(--primary-ink);
    font-weight: 600;
  }
</style>
