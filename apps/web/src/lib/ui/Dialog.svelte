<!-- Modal dialog built on the native dialog element: focus moves inside, Tab stays trapped, Escape closes, and focus returns to the opener. Used by ConfirmDialog and pages that need a modal form. -->
<script lang="ts" module>
  let sequence = 0;
  export function nextDialogId(): string {
    sequence += 1;
    return `dialog-${sequence}`;
  }
</script>

<script lang="ts">
  import type { Snippet } from 'svelte';
  import { t } from '../i18n';
  import { FOCUSABLE_SELECTOR, nextFocusIndex } from './focus';
  import IconButton from './IconButton.svelte';
  import X from 'lucide-svelte/icons/x';

  interface Props {
    open?: boolean;
    title: string;
    onClose?: () => void;
    children: Snippet;
    actions?: Snippet;
  }

  let { open = $bindable(false), title, onClose, children, actions }: Props = $props();

  const titleId = nextDialogId();
  let dialog: HTMLDialogElement | undefined = $state();
  let opener: HTMLElement | null = null;

  $effect(() => {
    const element = dialog;
    if (!element) {
      return;
    }
    if (open && !element.open) {
      opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      element.showModal();
    } else if (!open && element.open) {
      element.close();
    }
  });

  function handleClosed(): void {
    open = false;
    onClose?.();
    opener?.focus();
    opener = null;
  }

  function trapTab(event: KeyboardEvent): void {
    if (event.key !== 'Tab' || !dialog) {
      return;
    }
    const items = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
    const target = nextFocusIndex(items.length, items.indexOf(document.activeElement as HTMLElement), event.shiftKey);
    if (target < 0) {
      return;
    }
    event.preventDefault();
    items[target]?.focus();
  }
</script>

<dialog bind:this={dialog} aria-labelledby={titleId} onclose={handleClosed} onkeydown={trapTab}>
  <div class="dialog-body">
    <header class="dialog-head">
      <h2 id={titleId}>{title}</h2>
      <IconButton label={t('ui.close')} icon={X} onclick={() => (open = false)} />
    </header>
    <div class="dialog-content">
      {@render children()}
    </div>
    {#if actions}<footer class="dialog-actions">{@render actions()}</footer>{/if}
  </div>
</dialog>

<style>
  dialog {
    width: min(32rem, calc(100vw - var(--space-8)));
    max-height: calc(100vh - var(--space-8));
    padding: 0;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--ink);
    box-shadow: var(--shadow-dialog);
  }

  dialog::backdrop {
    background: rgba(0, 0, 0, 0.45);
  }

  .dialog-body {
    padding: var(--space-6);
  }

  .dialog-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--space-3);
    margin-bottom: var(--space-4);
  }

  h2 {
    margin: 0;
  }

  .dialog-actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: var(--space-2);
    margin-top: var(--space-6);
  }
</style>
