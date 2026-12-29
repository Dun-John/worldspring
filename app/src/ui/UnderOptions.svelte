<script lang="ts">
  // What a site underground is asked to be: its size, and its levels and theme (Any: as the world's own are).
  import { SITE_SIZES, THEMES, type SiteSize } from '../gen/protocol';
  import { plainName } from '../render/plainNames';
  import Icon from './Icon.svelte';
  import { radios } from './roving';

  interface Props {
    /** The kind of site (`THEMES`' keys). */
    kind: string;
    /** The size's label (under a castle: not the castle's own size). */
    sizeLabel?: string;
    /** Which of them show here. */
    show: 'size' | 'depth';
    size: SiteSize | '';
    /** 0: any. */
    levels: number;
    theme: string;
  }

  let { kind, sizeLabel = 'Size', show, size = $bindable(), levels = $bindable(), theme = $bindable() }: Props = $props();

  const themes = $derived(THEMES[kind] ?? []);
  const label = (key: string) => plainName(key).replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
</script>

{#if show === 'size'}
  <div class="ws-field">
    {sizeLabel}
    <div class="ws-seg" role="radiogroup" use:radios aria-label={sizeLabel}>
      <button class:on={size === ''} role="radio" aria-checked={size === ''} onclick={() => (size = '')}>Any</button>
      {#each SITE_SIZES as s (s)}<button class:on={size === s} role="radio" aria-checked={size === s} onclick={() => (size = s)}>{label(s)}</button>{/each}
    </div>
  </div>
{:else}
  <div class="ws-row">
    <div class="ws-field ws-grow">
      Levels
      <div class="stepper">
        <button class="ws-icon-btn" onclick={() => (levels = Math.max(0, levels - 1))} disabled={levels === 0} aria-label="Fewer levels"><Icon name="minus" size={16} /></button>
        <span>{levels || 'Any'}</span>
        <button class="ws-icon-btn" onclick={() => (levels = Math.min(6, levels + 1))} disabled={levels === 6} aria-label="More levels"><Icon name="plus" size={16} /></button>
      </div>
    </div>
    {#if themes.length > 1}
      <label class="ws-field ws-grow">
        Theme
        <select class="ws-input" bind:value={theme}>
          <option value="">Any</option>
          {#each themes as t (t)}<option value={t}>{label(t)}</option>{/each}
        </select>
      </label>
    {/if}
  </div>
{/if}

<style>
  .stepper {
    display: flex;
    align-items: center;
    gap: 4px;
    border: 1px solid var(--line-field);
    border-radius: var(--radius-sm);
    background: var(--field);
  }
  .stepper span {
    flex: 1;
    text-align: center;
    color: var(--ink);
    font-size: 13px;
  }
</style>
