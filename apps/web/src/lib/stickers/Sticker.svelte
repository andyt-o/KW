<!-- Decorative notebook sticker. Renders only in the notebook theme with the showStickers preference on. Used by Landing.svelte and EmptyState.svelte. -->
<script lang="ts">
  import { preferences } from '../preferences/preferences.svelte';
  import { STICKERS, type StickerId } from './catalog';

  interface Props {
    id: StickerId;
    size?: number;
    tilt?: number;
  }

  const { id, size = 96, tilt = 0 }: Props = $props();

  const visible = $derived(preferences.current.theme === 'notebook' && preferences.current.showStickers);
</script>

{#if visible}
  <img
    class="sticker"
    src={STICKERS[id].src}
    alt=""
    aria-hidden="true"
    width={size}
    height={size}
    decoding="async"
    style:--sticker-size="{size}px"
    style:--tilt="{tilt}deg"
  />
{/if}

<style>
  .sticker {
    display: block;
    width: var(--sticker-size);
    height: var(--sticker-size);
    transform: rotate(var(--tilt));
    pointer-events: none;
  }

  :global([data-motion='reduce']) .sticker {
    transform: none;
  }
</style>
