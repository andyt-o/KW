<!-- Status or error message box used by pages and the shell. Announces through a live region, can show an icon, and can be dismissed. -->
<script lang="ts">
  import { t } from '../i18n';
  import type { IconComponent } from './icon-types';

  interface Props {
    tone?: 'info' | 'error' | 'success' | 'warning';
    message: string;
    icon?: IconComponent;
    onDismiss?: () => void;
  }

  const { tone = 'info', message, icon, onDismiss }: Props = $props();
</script>

<div class="notice notice-{tone}" role={tone === 'error' ? 'alert' : 'status'}>
  <p class="notice-text">
    {#if icon}
      {@const Icon = icon}
      <Icon size={20} strokeWidth={2} />
    {/if}
    <span>{message}</span>
  </p>
  {#if onDismiss}
    <button type="button" class="button button-quiet" aria-label={t('notice.dismissLabel')} onclick={onDismiss}>
      {t('common.dismiss')}
    </button>
  {/if}
</div>

<style>
  .notice {
    display: flex;
    gap: var(--space-3);
    align-items: center;
    justify-content: space-between;
    padding: var(--space-3) var(--space-4);
    border: 1px solid var(--line-strong);
    border-left-width: 4px;
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--ink);
    margin-bottom: var(--space-4);
  }

  .notice p {
    margin: 0;
  }

  .notice-text {
    display: flex;
    gap: var(--space-2);
    align-items: center;
  }

  .notice-error {
    border-left-color: var(--danger);
  }

  .notice-success {
    border-left-color: var(--success);
  }

  .notice-info {
    border-left-color: var(--secondary);
  }

  .notice-warning {
    border-left-color: var(--warning);
  }
</style>
