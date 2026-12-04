<!-- Terms of service page (#/terms): shows the current terms version and links to the full text. Calls getCurrentTerms. -->
<script lang="ts">
  import { api } from '../lib/api/client';
  import type { CurrentTerms } from '../lib/api/generated';
  import { t } from '../lib/i18n';
  import Card from '../lib/ui/Card.svelte';
  import { describeError } from '../lib/ui/errors';
  import Notice from '../lib/ui/Notice.svelte';
  import PageHeader from '../lib/ui/PageHeader.svelte';

  let terms = $state<CurrentTerms | null>(null);
  let failure = $state<string | null>(null);

  $effect(() => {
    api
      .call('getCurrentTerms')
      .then((value) => {
        terms = value;
      })
      .catch((error: unknown) => {
        failure = describeError(error);
      });
  });
</script>

<PageHeader title={t('terms.title')} />
{#if failure}
  <Notice tone="error" message={failure} />
{:else if terms}
  <Card>
    <p>{t('terms.version', { version: terms.version })}</p>
    <p><a href={terms.url} rel="noopener noreferrer" target="_blank">{t('terms.openFull')}</a></p>
  </Card>
{:else}
  <Card>
    <p>{t('common.loading')}</p>
  </Card>
{/if}
