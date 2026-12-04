<!-- Inline loading indicator announced as a status message. Used by App.svelte and pages while data loads. -->
<script lang="ts">
  import Loader from 'lucide-svelte/icons/loader-circle';
  import { t } from '../i18n';

  interface Props {
    label?: string;
  }

  const { label = t('common.loading') }: Props = $props();
</script>

<div class="spinner" role="status">
  <Loader class="spin" size={24} strokeWidth={2} aria-hidden="true" />
  <span>{label}</span>
</div>

<style>
  .spinner {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    color: var(--ink-muted);
  }

  :global(.spin) {
    animation: spin 900ms linear infinite;
  }

  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
</style>
