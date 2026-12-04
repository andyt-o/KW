<!-- Page title, description, and an optional actions slot on one row that wraps below 768px. Used at the top of every routed page. -->
<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    title: string;
    description?: string;
    actions?: Snippet;
  }

  const { title, description, actions }: Props = $props();
</script>

<header class="page-header">
  <div class="text">
    <h1>{title}</h1>
    {#if description}<p class="description">{description}</p>{/if}
  </div>
  {#if actions}<div class="actions">{@render actions()}</div>{/if}
</header>

<style>
  .page-header {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--space-4);
    margin-bottom: var(--space-8);
  }

  .text {
    min-width: 0;
  }

  h1 {
    margin-bottom: var(--space-2);
  }

  .description {
    margin: 0;
    color: var(--ink-muted);
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
</style>
