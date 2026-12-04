<!-- Native select with a visible label, optional hint and error text. Works with bind:value or with a value prop plus onchange, so store-driven settings update from the store. Used by the account settings and map forms. -->
<script lang="ts">
  interface Option {
    value: string;
    label: string;
  }

  interface Props {
    id: string;
    label: string;
    value?: string;
    options: readonly Option[];
    name?: string;
    hint?: string;
    error?: string;
    disabled?: boolean;
    onchange?: (value: string) => void;
  }

  let {
    id,
    label,
    value = $bindable(''),
    options,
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

<div class="field">
  <label for={id}>{label}</label>
  <select
    {id}
    {name}
    bind:value
    {disabled}
    aria-describedby={describedBy}
    aria-invalid={error ? 'true' : undefined}
    onchange={(event) => onchange?.(event.currentTarget.value)}
  >
    {#each options as option (option.value)}
      <option value={option.value}>{option.label}</option>
    {/each}
  </select>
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

  select {
    min-height: var(--touch-target);
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--ink);
    font: inherit;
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
