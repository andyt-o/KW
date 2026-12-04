<!-- Single-line text input with a visible label, optional hint and error text wired through aria-describedby. Used by forms on the sign-in, account, and map pages. -->
<script lang="ts">
  import type { HTMLInputAttributes } from 'svelte/elements';

  interface Props {
    id: string;
    label: string;
    value?: string;
    type?: 'text' | 'email' | 'password' | 'url' | 'search' | 'tel';
    name?: string;
    hint?: string;
    error?: string;
    required?: boolean;
    disabled?: boolean;
    autocomplete?: HTMLInputAttributes['autocomplete'];
    maxlength?: number;
    inputmode?: 'text' | 'numeric' | 'decimal' | 'email' | 'url' | 'tel' | 'search';
    min?: number;
  }

  let {
    id,
    label,
    value = $bindable(''),
    type = 'text',
    name,
    hint,
    error,
    required = false,
    disabled = false,
    autocomplete,
    maxlength,
    inputmode,
    min,
  }: Props = $props();

  const describedBy = $derived(
    [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter((item) => item !== null).join(' ') || undefined,
  );
</script>

<div class="field">
  <label for={id}>{label}{#if required} <span aria-hidden="true">*</span>{/if}</label>
  <input
    {id}
    {name}
    {type}
    bind:value
    {required}
    {disabled}
    {autocomplete}
    {maxlength}
    {inputmode}
    {min}
    aria-describedby={describedBy}
    aria-invalid={error ? 'true' : undefined}
  />
  {#if hint}<p id="{id}-hint" class="hint">{hint}</p>{/if}
  {#if error}<p id="{id}-error" class="error">{error}</p>{/if}
</div>

<style>
  .field {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    margin-bottom: var(--space-4);
  }

  label {
    font-weight: 600;
  }

  input {
    min-height: var(--touch-target);
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--ink);
    font: inherit;
  }

  input[aria-invalid='true'] {
    border-color: var(--danger);
  }

  .hint,
  .error {
    margin: 0;
    font-size: var(--font-size-small);
  }

  .hint {
    color: var(--ink-muted);
  }

  .error {
    color: var(--danger);
  }
</style>
