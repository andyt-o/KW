<!-- Footer with links to the terms and the privacy notice. Mounted by App.svelte on every page. -->
<script lang="ts">
  import { t } from '../i18n';
</script>

<footer class="app-footer">
  <nav aria-label={t('a11y.footer')}>
    <ul>
      <li><a href="#/terms">{t('shell.footer.terms')}</a></li>
      <li><a href="#/privacy">{t('shell.footer.privacy')}</a></li>
    </ul>
  </nav>
</footer>

<style>
  ul {
    display: flex;
    gap: var(--space-4);
    list-style: none;
    margin: 0;
    padding: 0;
  }
</style>
