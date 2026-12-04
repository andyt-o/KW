<!-- Circular initials avatar labelled with the member's name. Used in member lists, chat, and the map header. -->
<script lang="ts">
  import { initials } from './initials';

  interface Props {
    name: string;
    size?: 'sm' | 'md';
  }

  const { name, size = 'md' }: Props = $props();
</script>

<span class="avatar avatar-{size}" role="img" aria-label={name}>{initials(name)}</span>

<style>
  .avatar {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 40px;
    height: 40px;
    border-radius: var(--radius-pill);
    background: var(--primary);
    color: var(--primary-ink);
    font-weight: 600;
    flex-shrink: 0;
  }

  .avatar-sm {
    width: 28px;
    height: 28px;
    font-size: var(--font-size-caption);
  }
</style>
