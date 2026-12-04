<!-- Unstyled list container with dividers between items. Used with ListItem for member, poll, and audit lists. -->
<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    label: string;
    children: Snippet;
  }

  const { label, children }: Props = $props();
</script>

<ul class="list" aria-label={label}>
  {@render children()}
</ul>

<style>
  .list {
    margin: 0;
    padding: 0;
    list-style: none;
  }
</style>
