<!-- Banner shown while the browser reports no connection. Local changes stay on the page. Mounted by App.svelte. -->
<script lang="ts">
  import WifiOff from 'lucide-svelte/icons/wifi-off';
  import { t } from '../i18n';
  import { connection } from '../net/online.svelte';
  import Notice from '../ui/Notice.svelte';

  let dismissed = $state(false);
  const visible = $derived(!connection.online && !dismissed);

  $effect(() => {
    if (connection.online) {
      dismissed = false;
    }
  });
</script>

{#if visible}
  <Notice tone="info" message={t('shell.offline')} icon={WifiOff} onDismiss={() => (dismissed = true)} />
{/if}
