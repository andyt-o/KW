<!-- Landing page (#/): hero with sign-up, sign-in, and discover entry points, then the main features. Calls no API. -->
<script lang="ts">
  import NotebookPen from 'lucide-svelte/icons/notebook-pen';
  import MapPin from 'lucide-svelte/icons/map-pin';
  import Route from 'lucide-svelte/icons/route';
  import PageHeader from '../lib/ui/PageHeader.svelte';
  import Section from '../lib/ui/Section.svelte';
  import { t } from '../lib/i18n';
  import logoMark from '../assets/art/logo-mark.webp';
  import Sticker from '../lib/stickers/Sticker.svelte';

  const features = [
    { icon: NotebookPen, title: 'landing.featurePlanTitle', body: 'landing.featurePlanBody' },
    { icon: MapPin, title: 'landing.featureMapTitle', body: 'landing.featureMapBody' },
    { icon: Route, title: 'landing.featureRoutesTitle', body: 'landing.featureRoutesBody' },
  ] as const;
</script>

{#snippet entryPoints()}
  <a class="link-button" href="#/sign-up">{t('landing.start')}</a>
  <a href="#/sign-in">{t('landing.haveAccount')}</a>
  <a href="#/discover">{t('landing.discover')}</a>
{/snippet}

<div class="hero">
  <div class="hero-text">
    <p class="eyebrow">{t('app.tagline')}</p>
    <PageHeader title={t('landing.title')} description={t('landing.intro')} actions={entryPoints} />
  </div>
  <div class="hero-art">
    <img class="hero-mark" src={logoMark} alt="" width="144" height="144" aria-hidden="true" />
    <div class="hero-stickers">
      <Sticker id="camera" size={96} tilt={-2} />
      <Sticker id="palm-tree" size={96} tilt={2} />
    </div>
  </div>
</div>

<Section title={t('landing.featuresTitle')}>
  <ul class="features">
    {#each features as feature (feature.title)}
      {@const Icon = feature.icon}
      <li class="feature">
        <span class="icon"><Icon size={24} strokeWidth={2} aria-hidden="true" /></span>
        <h3>{t(feature.title)}</h3>
        <p>{t(feature.body)}</p>
      </li>
    {/each}
  </ul>
</Section>

<style>
  .hero {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-6);
    padding-top: var(--space-4);
    padding-bottom: var(--space-6);
  }

  .hero-text {
    min-width: 0;
    flex: 1 1 20rem;
  }

  .hero-art {
    display: flex;
    align-items: center;
    gap: var(--space-4);
  }

  .hero-mark {
    width: 144px;
    height: 144px;
  }

  .hero-stickers {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .hero :global(.page-header) {
    flex-direction: column;
    align-items: flex-start;
  }

  .hero :global(h1) {
    max-width: 18ch;
    font-size: var(--font-size-display);
  }

  .eyebrow {
    margin: 0 0 var(--space-2);
    color: var(--secondary);
    font-size: var(--font-size-small);
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .features {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
    gap: var(--space-6);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .feature p {
    margin-bottom: 0;
  }

  .icon {
    display: inline-flex;
    margin-bottom: var(--space-3);
    padding: var(--space-2);
    border-radius: var(--radius);
    background: var(--paper);
    color: var(--secondary);
  }

  .feature h3 {
    margin-bottom: var(--space-2);
    font-size: var(--font-size-lead);
  }
</style>
