<!-- Checkbox with its label, optional hint and error text wired through aria-describedby. Works with bind:checked or with a checked prop plus onchange. The label is a string, or a labelContent snippet when it needs a link. Used by permission, preference, and terms toggles. -->
<script lang="ts">
  import type { Snippet } from 'svelte';

  interface BaseProps {
    id: string;
    name?: string;
    checked?: boolean;
    hint?: string;
    error?: string;
    disabled?: boolean;
    onchange?: (checked: boolean) => void;
  }

  type LabelProps = { label: string; labelContent?: undefined } | { label?: undefined; labelContent: Snippet };

  type Props = BaseProps & LabelProps;

  let {
    id,
    label,
    labelContent,
    checked = $bindable(false),
    name,
    hint,
    error,
    disabled = false,
    onchange,
  }: Props = $props();

  const describedBy = $derived(
    [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter((item) => item !== null).join(' ') || undefined,
  );
</script>

<div class="check">
  <label>
    <input
      type="checkbox"
      {id}
      {name}
      bind:checked
      {disabled}
      onchange={(event) => onchange?.(event.currentTarget.checked)}
      aria-describedby={describedBy}
      aria-invalid={error ? 'true' : undefined}
    />
    <span>{#if labelContent}{@render labelContent()}{:else}{label}{/if}</span>
  </label>
  {#if hint}<p id="{id}-hint" class="hint">{hint}</p>{/if}
  {#if error}<p id="{id}-error" class="error">{error}</p>{/if}
</div>

<style>
  .check {
    margin-bottom: var(--space-3);
  }

  label {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--touch-target);
    cursor: pointer;
  }

  input {
    width: 20px;
    height: 20px;
    margin: 0;
    accent-color: var(--primary);
  }

  .hint,
  .error {
    margin: 0 0 0 calc(20px + var(--space-2));
    font-size: var(--font-size-small);
  }

  .hint {
    color: var(--ink-muted);
  }

  .error {
    color: var(--danger);
  }
</style>
