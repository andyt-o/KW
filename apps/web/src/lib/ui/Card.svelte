<!-- Surface container with border and padding for grouped content. Used by pages and sections to separate blocks of content. -->
<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();
</script>

<div class="card">
  {@render children()}
</div>

<style>
  .card {
    padding: var(--space-4) var(--space-6);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--surface);
    box-shadow: var(--shadow-float);
    margin-bottom: var(--space-6);
  }
</style>
