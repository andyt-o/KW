<!-- Fallback for routes in the route table whose page is not built yet. Shown instead of a blank screen. Calls no API. -->
<script lang="ts">
  import Construction from 'lucide-svelte/icons/construction';
  import EmptyState from '../lib/ui/EmptyState.svelte';
  import PageHeader from '../lib/ui/PageHeader.svelte';
  import { t } from '../lib/i18n';
</script>

{#snippet backLink()}
  <a class="link-button link-button-quiet" href="#/maps">{t('notFound.back')}</a>
{/snippet}

<PageHeader title={t('notBuilt.title')} />
<EmptyState message={t('notBuilt.body')} icon={Construction} action={backLink} />
