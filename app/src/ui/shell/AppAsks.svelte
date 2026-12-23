<script module lang="ts">
  import type { RestorePlan } from '../../world/library';
  import type { VersionChoice } from './VersionAsk.svelte';

  /** Where an opened world came from. */
  export type Source = 'file' | 'library' | 'link' | 'mapd';
  export type OpenChoice = 'mine' | 'theirs' | 'clean' | 'download' | 'cancel';
  /** The question `pickEdits` asks, until answered (`sync`: mine are mapd's copy). */
  export type OpenAskState = { from: Source; sync: boolean; mine: string[]; theirs: string[]; canCancel: boolean; choose: (c: OpenChoice) => void };
  export type RestoreAskState = { plan: RestorePlan; choose: (c: 'keep' | 'replace' | 'cancel') => void };
  export type VersionAskState = { from: number; kept: boolean; edited: boolean; played: boolean; anew: number | null; reshaped: boolean; canCancel: boolean; choose: (c: VersionChoice) => void };
</script>

<script lang="ts">
  // The app's questions over the map (the table, an older version, an opened world's edits,
  // a place's removal, the generated streets, buildings in the way, a backup's restore).
  import type { Feature } from '../../gen/protocol';
  import type { BuildTools } from '../../editor/tools/build.svelte';
  import type { PlaceTools } from '../../editor/tools/places.svelte';
  import type { streetTools } from '../../editor/tools/streets.svelte';
  type StreetsTools = ReturnType<typeof streetTools>;
  import { tableAsk } from '../../online/tableSync.svelte';
  import { GEN_VERSION } from '../../world/world';
  import Choice, { type ChoiceButton } from './Choice.svelte';
  import VersionAsk from './VersionAsk.svelte';

  interface Props {
    versionAsk: VersionAskState | null;
    openAsk: OpenAskState | null;
    restoreAsk: RestoreAskState | null;
    featureById: Map<string, Feature>;
    genSeconds: number | null;
    P: PlaceTools;
    T: StreetsTools;
    B: BuildTools;
  }
  let { versionAsk, openAsk, restoreAsk, featureById, genSeconds, P, T, B }: Props = $props();

  const openButtons = $derived.by((): ChoiceButton<OpenChoice>[] => {
    const a = openAsk;
    if (!a) return [];
    return [
      ...(a.canCancel ? [{ label: 'Cancel', value: 'cancel', kind: 'quiet' } as const] : []),
      { label: 'Download mine', value: 'download', icon: 'download' } as const,
      { label: 'Start clean', value: 'clean', kind: 'danger' } as const,
      ...(a.theirs.length ? [{ label: a.from === 'link' ? 'Use the link’s' : a.from === 'mapd' ? 'Use live sync’s' : a.from === 'library' ? 'Use the saved ones' : 'Use the file’s', value: 'theirs' } as const] : []),
      { label: 'Keep mine', value: 'mine', kind: 'primary' } as const,
    ];
  });
</script>

{#if tableAsk.choose}
  {@const choose = tableAsk.choose}
  <Choice
    title="This table changed on another device"
    icon="pawn"
    buttons={[
      { label: 'Keep this one', value: 'keep', kind: 'quiet' },
      { label: 'Use that one', value: 'use', kind: 'primary' },
    ]}
    onChoose={(v) => choose(v === 'keep')}
  >
    <p>This world’s play table (tokens, fog, doors and drawings) was changed on another device, and here too since it was last saved to your account.</p>
    <p class="ws-muted">Use that one to take the other device’s table here; keep this one to save this table over it.</p>
  </Choice>
{/if}
{#if versionAsk}<VersionAsk from={versionAsk.from} to={GEN_VERSION} kept={versionAsk.kept} edited={versionAsk.edited} played={versionAsk.played} anew={versionAsk.anew} reshaped={versionAsk.reshaped} canCancel={versionAsk.canCancel} onChoose={versionAsk.choose} />{/if}
{#if openAsk}
  {@const what = openAsk.from === 'link' ? 'link' : openAsk.from === 'library' ? 'saved world' : 'file'}
  <Choice title="This world has changes here already" icon="globe" buttons={openButtons} onChoose={openAsk.choose}>
    {#if openAsk.from === 'mapd'}
      <p>This browser has changes to this world that live sync never had: {openAsk.mine.join(', ')}.</p>
      <p>
        {#if openAsk.theirs.length}Live sync’s copy has changes of its own: {openAsk.theirs.join(', ')}.{:else}Live sync’s copy has no changes.{/if}
        Keep yours (they replace live sync’s copy), take live sync’s, or start clean; nothing is mixed.
      </p>
    {:else}
      <p>{openAsk.sync ? 'Live sync keeps other changes to this world' : 'This browser has changes to this world'}: {openAsk.mine.join(', ')}.</p>
      <p>
        {#if openAsk.theirs.length}The {what} brings changes of its own: {openAsk.theirs.join(', ')}.{:else}The {what} brings no changes.{/if}
        Keep yours, take the {what}’s, or start clean; nothing is mixed.
      </p>
    {/if}
    <p class="ws-muted">If yours give way, Undo brings them back while this page is open. Download them to keep a copy.</p>
  </Choice>
{/if}
{#if P.removeAsk}
  {@const q = P.removeAsk}
  {@const verb = q.r.a && !q.r.card ? 'Take back' : 'Delete'}
  {@const kind = (q.r.id && featureById.get(q.r.id)?.kind) || 'village'}
  {@const own = q.on ? q.on.notes + q.on.npcs + q.on.plots + q.on.names : 0}
  {@const layout = q.on ? q.on.buildings + q.on.designs + q.on.towns : 0}
  <Choice
    title="{verb} {q.r.name}?"
    icon={kind === 'metropolis' ? 'wards' : kind === 'city' ? 'castle' : kind === 'town' ? 'building' : 'home'}
    buttons={[
      { label: 'Cancel', value: 'no', kind: 'quiet' },
      { label: verb, value: 'yes', kind: 'primary' },
    ]}
    onChoose={(v) => q.choose(v === 'yes')}
  >
    {#if q.r.a?.changes}
      <p>The world is made again as it was before{genSeconds ? ` (about ${genSeconds} s)` : ''}; the changes wait for a remake again.</p>
    {:else}
      <p>The world is made again without it{genSeconds ? ` (about ${genSeconds} s)` : ''}; towns and roads near it may move back.</p>
    {/if}
    {#if own || layout}
      <p>What was made on it stays in Notes, set aside as “Deleted: {q.r.name}”: {P.madeWords(q.on!)}.{layout ? ' Its building changes and designed interiors are set aside too.' : ''}</p>
    {/if}
    {#if q.tokens}<p>{q.tokens} play {q.tokens === 1 ? 'token in it waits' : 'tokens in it wait'} outside.</p>{/if}
    {#if q.others}<p class="ws-muted">Changes to towns and sites that come out differently are set aside. Undo starts afresh.</p>{/if}
  </Choice>
{/if}
{#if T.streetBackAsk}
  <Choice
    title="Back to the generated streets?"
    icon="reset"
    buttons={[
      { label: 'Cancel', value: 'no', kind: 'quiet' },
      { label: 'Back to generated', value: 'yes', kind: 'danger' },
    ]}
    onChoose={(v) => ((T.streetBackAsk = false), v === 'yes' && void T.streetChange({ op: 'back_to_generated' }, 'back'))}
  >
    <p>
      {T.townName ?? 'The town'} is laid out again as it was before it was laid out by hand: every street, block and junction drawn or moved since goes
      (with the ward editor’s changes from before, if any). Undo brings them back.
    </p>
  </Choice>
{/if}
{#if B.inWayAsk}
  {@const ask = B.inWayAsk}
  <Choice
    title="Buildings in the way"
    icon={ask.what === 'castle' ? 'castle' : 'wall'}
    buttons={[
      { label: 'Cancel', value: 'no', kind: 'quiet' },
      { label: `Take ${ask.count === 1 ? 'it' : 'them'} away and build`, value: 'yes', kind: 'primary' },
    ]}
    onChoose={(v) => ask.choose(v === 'yes')}
  >
    <p>
      {ask.count} of the town’s own {ask.count === 1 ? 'building stands' : 'buildings stand'} where the {ask.what} would go. Take {ask.count === 1 ? 'it' : 'them'} away with
      it? Undo brings {ask.count === 1 ? 'it' : 'them'} back.
    </p>
  </Choice>
{/if}
{#if restoreAsk}
  {@const p = restoreAsk.plan}
  {@const choose = restoreAsk.choose}
  <Choice
    title="Restore this backup?"
    icon="upload"
    buttons={[
      { label: 'Cancel', value: 'cancel', kind: 'quiet' },
      ...(p.differ.length ? [{ label: 'Take the backup’s', value: 'replace', kind: 'danger' } as const, { label: 'Keep mine', value: 'keep', kind: 'primary' } as const] : [{ label: 'Restore', value: 'keep', kind: 'primary' } as const]),
    ]}
    onChoose={choose}
  >
    <p>
      It holds changes to {p.edited} {p.edited === 1 ? 'world' : 'worlds'} and {p.pictures} {p.pictures === 1 ? 'picture' : 'pictures'}, and adds
      {p.worlds} saved {p.worlds === 1 ? 'world' : 'worlds'} to the library. Nothing this browser has is deleted.
    </p>
    {#if p.differ.length}
      <p>
        {p.differ.length} {p.differ.length === 1 ? 'world has' : 'worlds have'} other changes here than in the backup: keep this browser’s, or
        take the backup’s for {p.differ.length === 1 ? 'it' : 'them'}?
      </p>
    {/if}
  </Choice>
{/if}
