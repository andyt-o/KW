<!-- Horizontal row that wraps its fields on narrow screens. Used to place related inputs and buttons side by side. -->
<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    children: Snippet;
    align?: 'start' | 'end' | 'center';
  }

  const { children, align = 'end' }: Props = $props();
</script>

<div class="row" style:justify-content={align === 'start' ? 'flex-start' : align === 'center' ? 'center' : 'flex-end'}>
  {@render children()}
</div>

<style>
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: var(--space-3);
    margin-bottom: var(--space-4);
  }
</style>
