<!-- Empty-list message with an optional icon and action slot. Used where a list, search, or page has no content yet. -->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { IconComponent } from './icon-types';
  import Sticker from '../stickers/Sticker.svelte';
  import type { StickerId } from '../stickers/catalog';

  interface Props {
    message: string;
    icon?: IconComponent;
    sticker?: StickerId;
    action?: Snippet;
  }

  const { message, icon: Icon, sticker, action }: Props = $props();
</script>

<div class="empty">
  {#if Icon}
    <span class="icon"><Icon size={24} strokeWidth={2} aria-hidden="true" /></span>
  {/if}
  {#if sticker}
    <Sticker id={sticker} size={72} tilt={-2} />
  {/if}
  <p>{message}</p>
  {#if action}<div class="action">{@render action()}</div>{/if}
</div>

<style>
  .empty {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--space-2);
    padding: var(--space-6);
    border: 1px dashed var(--line-strong);
    border-radius: var(--radius);
    color: var(--ink-muted);
  }

  .icon {
    display: inline-flex;
    padding: var(--space-2);
    border-radius: var(--radius-pill);
    background: var(--paper);
    color: var(--ink-muted);
  }

  p {
    margin: 0;
  }

  .action {
    margin-top: var(--space-1);
  }
</style>
