<!-- Small status label with a tone colour and pill shape. Used for roles, visibility, and state chips in lists. -->
<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    tone?: 'neutral' | 'primary' | 'success' | 'warning' | 'danger';
    children: Snippet;
  }

  const { tone = 'neutral', children }: Props = $props();
</script>

<span class="badge badge-{tone}">{@render children()}</span>

<style>
  .badge {
    display: inline-flex;
    align-items: center;
    padding: 2px var(--space-2);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-pill);
    background: var(--paper);
    color: var(--ink);
    font-size: var(--font-size-caption);
    font-weight: 600;
    white-space: nowrap;
  }

  .badge-primary {
    border-color: var(--primary);
    color: var(--primary);
  }

  .badge-success {
    border-color: var(--success);
    color: var(--success);
  }

  .badge-warning {
    border-color: var(--warning);
    color: var(--warning);
  }

  .badge-danger {
    border-color: var(--danger);
    color: var(--danger);
  }
</style>
