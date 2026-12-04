<!-- Privacy notice page (#/privacy): what is collected and why, following requirements section 12. Calls no API. -->
<script lang="ts">
  import PageHeader from '../lib/ui/PageHeader.svelte';
  import Section from '../lib/ui/Section.svelte';
  import { t } from '../lib/i18n';
</script>

<PageHeader title={t('privacy.title')} description={t('privacy.intro')} />

<Section title={t('privacy.accountTitle')}>
  <p>{t('privacy.accountBody')}</p>
</Section>
<Section title={t('privacy.mapTitle')}>
  <p>{t('privacy.mapBody')}</p>
</Section>
<Section title={t('privacy.locationTitle')}>
  <p>{t('privacy.locationBody')}</p>
</Section>
<Section title={t('privacy.preferencesTitle')}>
  <p>{t('privacy.preferencesBody')}</p>
</Section>
