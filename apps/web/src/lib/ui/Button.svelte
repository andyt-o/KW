<!-- Button with primary, secondary, quiet, or danger styling, an optional Lucide icon, and a loading state. Used by pages and the shell in place of bare .button links. -->
<script lang="ts">
  import Loader from 'lucide-svelte/icons/loader-circle';
  import type { Snippet } from 'svelte';
  import { t } from '../i18n';
  import type { IconComponent } from './icon-types';

  interface Props {
    variant?: 'primary' | 'secondary' | 'quiet' | 'danger';
    size?: 'md' | 'sm';
    type?: 'button' | 'submit';
    icon?: IconComponent;
    label?: string;
    loading?: boolean;
    disabled?: boolean;
    onclick?: (event: MouseEvent) => void;
    children?: Snippet;
  }

  const {
    variant = 'primary',
    size = 'md',
    type = 'button',
    icon: Icon,
    label,
    loading = false,
    disabled = false,
    onclick,
    children,
  }: Props = $props();
</script>

<button
  {type}
  class="button button-{variant} button-{size}"
  class:icon-only={!children}
  aria-label={label}
  aria-busy={loading ? 'true' : undefined}
  disabled={disabled || loading}
  {onclick}
>
  {#if loading}
    <Loader class="spin" size={20} strokeWidth={2} aria-label={t('common.loading')} />
  {:else if Icon}
    <Icon size={20} strokeWidth={2} aria-hidden="true" />
  {/if}
  {#if children}{@render children()}{/if}
</button>

<style>
  .button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--space-2);
    min-height: var(--touch-target);
    min-width: var(--touch-target);
    padding: var(--space-2) var(--space-4);
    border: 1px solid transparent;
    border-radius: var(--radius);
    font: inherit;
    font-weight: 600;
    line-height: 1.2;
    cursor: pointer;
    text-decoration: none;
    transition: background-color 150ms ease, border-color 150ms ease;
  }

  .button-sm {
    min-height: 36px;
    padding: var(--space-1) var(--space-3);
    font-size: var(--font-size-small);
  }

  .icon-only {
    padding: 0;
  }

  .button-primary {
    background: var(--primary);
    color: var(--primary-ink);
  }

  .button-secondary {
    background: var(--surface);
    border-color: var(--line-strong);
    color: var(--ink);
  }

  .button-quiet {
    background: transparent;
    border-color: var(--line-strong);
    color: var(--ink);
  }

  .button-danger {
    background: var(--danger);
    color: var(--surface);
  }

  .button:disabled {
    cursor: not-allowed;
    opacity: 0.6;
  }

  :global(.spin) {
    animation: spin 900ms linear infinite;
  }

  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
</style>
