<script lang="ts">
  // Play's tool row under the dock's header, over its tabs (all that shows when the panel is
  // folded down). Each tool's tooltip says what it does, its key and how to use it.
  import Icon from '../Icon.svelte';
  import { PLAY_TOOLS } from '../../play/tools';
  import type { Tool } from '../../play/controller';

  interface Props {
    /** The tool in hand. */
    tool: Tool;
    onTool: (t: Tool) => void;
  }
  let { tool, onTool }: Props = $props();
</script>

<div class="ws-seg tools" role="toolbar" aria-label="Play tools">
  {#each PLAY_TOOLS as t (t.key)}
    <button class:on={tool === t.key} aria-pressed={tool === t.key} title="{t.label} ({t.kbd}): {t.hint}" aria-label={t.label} onclick={() => onTool(t.key)}>
      <Icon name={t.icon} size={16} /><span>{t.short}</span>
    </button>
  {/each}
</div>

<style>
  .tools {
    margin: 0 6px 6px;
  }
  .tools > button {
    flex-direction: column;
    gap: 0;
    padding: 4px 2px;
    font-size: 11px;
    line-height: 1.2;
    text-align: center;
  }
</style>
