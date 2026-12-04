<!-- Not found page (#/404 and unmatched hashes): explains the miss and links back to the maps list. Calls no API. -->
<script lang="ts">
  import SearchX from 'lucide-svelte/icons/search-x';
  import EmptyState from '../lib/ui/EmptyState.svelte';
  import PageHeader from '../lib/ui/PageHeader.svelte';
  import { t } from '../lib/i18n';
</script>

{#snippet backLink()}
  <a class="link-button" href="#/maps">{t('notFound.back')}</a>
{/snippet}

<PageHeader title={t('notFound.title')} />
<EmptyState message={t('notFound.body')} icon={SearchX} action={backLink} />
