<!-- Disclosure button that shows a panel of controls. The trigger snippet supplies its accessible name. Closes on Escape or an outside click and returns focus to the trigger. Used by the shell appearance and account menus. -->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { nextDialogId } from './Dialog.svelte';

  interface Props {
    panelLabel: string;
    trigger: Snippet;
    children: Snippet<[() => void]>;
  }

  const { panelLabel, trigger: triggerContent, children }: Props = $props();

  const panelId = nextDialogId();
  let expanded = $state(false);
  let wrap: HTMLDivElement | undefined = $state();
  let trigger: HTMLButtonElement | undefined = $state();

  function close(): void {
    expanded = false;
  }

  function onKeydown(event: KeyboardEvent): void {
    if (expanded && event.key === 'Escape') {
      close();
      trigger?.focus();
    }
  }

  function onPointerDown(event: PointerEvent): void {
    if (expanded && wrap && !wrap.contains(event.target as Node)) {
      close();
    }
  }
</script>

<svelte:window onkeydown={onKeydown} onpointerdown={onPointerDown} />

<div class="popover" bind:this={wrap}>
  <button
    bind:this={trigger}
    type="button"
    class="trigger"
    aria-expanded={expanded}
    aria-controls={panelId}
    onclick={() => (expanded = !expanded)}
  >
    {@render triggerContent()}
  </button>
  {#if expanded}
    <div id={panelId} class="panel" role="group" aria-label={panelLabel}>
      {@render children(close)}
    </div>
  {/if}
</div>

<style>
  .popover {
    position: relative;
    display: inline-flex;
  }

  .trigger {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    min-width: var(--touch-target);
    min-height: var(--touch-target);
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    cursor: pointer;
  }

  .panel {
    position: absolute;
    top: calc(100% + var(--space-2));
    right: 0;
    z-index: 20;
    min-width: 15rem;
    max-width: calc(100vw - var(--space-8));
    padding: var(--space-4);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--ink);
    box-shadow: var(--shadow-dialog);
  }
</style>
