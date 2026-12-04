<!-- Multi-line text input with a visible label, optional hint and error text wired through aria-describedby. Used by notes, chat, and descriptions. -->
<script lang="ts">
  interface Props {
    id: string;
    label: string;
    value?: string;
    rows?: number;
    name?: string;
    hint?: string;
    error?: string;
    required?: boolean;
    disabled?: boolean;
    maxlength?: number;
  }

  let {
    id,
    label,
    value = $bindable(''),
    rows = 4,
    name,
    hint,
    error,
    required = false,
    disabled = false,
    maxlength,
  }: Props = $props();

  const describedBy = $derived(
    [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter((item) => item !== null).join(' ') || undefined,
  );
</script>

<div class="field">
  <label for={id}>{label}{#if required} <span aria-hidden="true">*</span>{/if}</label>
  <textarea
    {id}
    {name}
    {rows}
    bind:value
    {required}
    {disabled}
    {maxlength}
    aria-describedby={describedBy}
    aria-invalid={error ? 'true' : undefined}
  ></textarea>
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

  textarea {
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    resize: vertical;
  }

  textarea[aria-invalid='true'] {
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
