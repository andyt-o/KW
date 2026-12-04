<!-- Fieldset with a legend, optional hint, and grouped controls such as radio sets and permission checkboxes. Used by the appearance menu and permission forms. -->
<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    legend: string;
    hint?: string;
    children: Snippet;
  }

  const { legend, hint, children }: Props = $props();
</script>

<fieldset class="group">
  <legend>{legend}</legend>
  {#if hint}<p class="hint">{hint}</p>{/if}
  <div class="items">
    {@render children()}
  </div>
</fieldset>

<style>
  .group {
    margin: 0 0 var(--space-4);
    padding: 0;
    border: 0;
    min-width: 0;
  }

  legend {
    padding: 0;
    margin-bottom: var(--space-2);
    font-weight: 600;
  }

  .hint {
    margin: 0 0 var(--space-2);
    font-size: var(--font-size-small);
    color: var(--ink-muted);
  }

  .items {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
  }
</style>
