<!-- Button that loads the next page of a list, with a loading state. Used under lists that page through the API. -->
<script lang="ts">
  import { t } from '../i18n';
  import Button from './Button.svelte';

  interface Props {
    loading?: boolean;
    onclick: () => void;
  }

  const { loading = false, onclick }: Props = $props();
</script>

<div class="more">
  <Button variant="secondary" {loading} {onclick}>{t('common.loadMore')}</Button>
</div>

<style>
  .more {
    display: flex;
    justify-content: center;
    padding-top: var(--space-4);
  }
</style>
