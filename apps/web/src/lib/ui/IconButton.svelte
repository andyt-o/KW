<!-- Icon-only button with an accessible name and a tooltip shown on hover and keyboard focus. Used by map pages for chat, role, poll, and trash actions. -->
<script lang="ts">
  import type { IconComponent } from './icon-types';

  interface Props {
    label: string;
    icon: IconComponent;
    onclick?: () => void;
    disabled?: boolean;
    danger?: boolean;
    pressed?: boolean;
  }

  const { label, icon: Icon, onclick, disabled = false, danger = false, pressed }: Props = $props();
</script>

<span class="icon-button-wrap">
  <button
    type="button"
    class="icon-button"
    class:danger
    aria-label={label}
    aria-pressed={pressed}
    {disabled}
    {onclick}
  >
    <Icon size={20} strokeWidth={2} />
  </button>
  <span class="tooltip" aria-hidden="true">{label}</span>
</span>

<style>
  .icon-button-wrap {
    position: relative;
    display: inline-flex;
  }

  .icon-button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 44px;
    min-height: 44px;
    padding: 0;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--ink);
    cursor: pointer;
  }

  .icon-button.danger {
    color: var(--danger);
  }

  .icon-button[aria-pressed='true'] {
    background: var(--primary);
    color: var(--primary-ink);
  }

  .icon-button:disabled {
    cursor: not-allowed;
    opacity: 0.6;
  }

  .tooltip {
    display: none;
    position: absolute;
    bottom: calc(100% + 4px);
    left: 50%;
    transform: translateX(-50%);
    z-index: 10;
    padding: 2px var(--space-2);
    border-radius: var(--radius);
    background: var(--ink);
    color: var(--paper);
    font-size: var(--font-size-small);
    white-space: nowrap;
    pointer-events: none;
  }

  .icon-button:hover + .tooltip,
  .icon-button:focus-visible + .tooltip {
    display: block;
  }
</style>
