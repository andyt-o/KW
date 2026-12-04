<!-- Confirmation dialog that replaces window.confirm, with a danger style for destructive actions. Used by account, settings, roles, and chat pages. -->
<script lang="ts">
  import { t } from '../i18n';
  import Button from './Button.svelte';
  import Dialog from './Dialog.svelte';

  interface Props {
    open?: boolean;
    title: string;
    message: string;
    confirmLabel?: string;
    danger?: boolean;
    onConfirm: () => void;
  }

  let { open = $bindable(false), title, message, confirmLabel, danger = false, onConfirm }: Props = $props();
</script>

<Dialog bind:open {title}>
  <p>{message}</p>
  {#snippet actions()}
    <Button variant="secondary" onclick={() => (open = false)}>{t('common.cancel')}</Button>
    <Button
      variant={danger ? 'danger' : 'primary'}
      onclick={() => {
        open = false;
        onConfirm();
      }}>{confirmLabel ?? t('common.save')}</Button
    >
  {/snippet}
</Dialog>
