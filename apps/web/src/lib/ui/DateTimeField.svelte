<!-- Date and time input bound to an ISO string or null, using datetime.ts for the conversion. Used by poll deadlines, stop dates, and invitation expiry. -->
<script lang="ts">
  import { fromIsoToLocal, toIsoOrNull } from './datetime';

  interface Props {
    id: string;
    label: string;
    value: string | null;
    hint?: string;
    error?: string;
    disabled?: boolean;
    onchange?: (iso: string | null) => void;
  }

  let { id, label, value = $bindable(null), hint, error, disabled = false, onchange }: Props = $props();

  let local = $state(fromIsoToLocal(value));

  function commit(): void {
    const iso = toIsoOrNull(local);
    value = iso;
    onchange?.(iso);
  }
</script>

<div class="field">
  <label for={id}>{label}</label>
  <input
    {id}
    type="datetime-local"
    bind:value={local}
    {disabled}
    aria-describedby={hint ? `${id}-hint` : undefined}
    aria-invalid={error ? 'true' : undefined}
    onchange={commit}
  />
  {#if hint}<p id="{id}-hint" class="hint">{hint}</p>{/if}
  {#if error}<p class="error">{error}</p>{/if}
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
