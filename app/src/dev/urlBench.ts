// The bench the address asks for (`?bench=…`), run once the world it names is shown.
import type { BenchResult } from './bench';
import type { Edits, WorldFile } from '../gen/protocol';
import type { MapView } from '../render/MapView';
import type { PlayController } from '../play/controller';

export interface UrlBenchHost {
  view: MapView;
  play: PlayController;
  /** Starts play mode and opens its section (awaited: play waits for the table's lock). */
  startPlay(): Promise<void>;
  edits(): Edits;
  /** Applies a bench's edit (not recorded in the history, not sent). */
  applyEdit(e: Edits): void;
  toast(text: string): void;
  setBench(r: BenchResult | null): void;
  setRunning(on: boolean): void;
  /** The default bench (`?bench=1`). */
  startBench(): void;
}

/** Runs the bench `params` name (none: nothing). `city`: the acceptance world, for `?bench=city`. */
export async function runUrlBench(params: URLSearchParams, city: WorldFile | null, host: UrlBenchHost): Promise<void> {
  const { view, play } = host;
  const benchMod = params.has('bench') && params.get('bench') !== 'heavy' ? await import('./bench') : null;
  if (params.get('bench') === 'play') {
    // (Awaited: play waits for the table's lock, and the bench fails without it.)
    await host.startPlay();
    host.setRunning(true);
    host.setBench(await benchMod!.runPlayBench(view, play));
    host.setRunning(false);
  } else if (params.get('bench') === 'play-inside') {
    // (Awaited: play waits for the table's lock, and the bench fails without it.)
    await host.startPlay();
    host.setRunning(true);
    host.setBench(await benchMod!.runPlayInsideBench(view, play));
    host.setRunning(false);
  } else if (params.get('bench') === 'sewer') {
    host.setRunning(true);
    host.setBench(await benchMod!.runSewerBench(view));
    host.setRunning(false);
  } else if (params.get('bench') === 'dungeon') {
    host.setRunning(true);
    host.setBench(await benchMod!.runDungeonBench(view));
    host.setRunning(false);
  } else if (params.get('bench') === 'edit') {
    host.setRunning(true);
    host.setBench(await benchMod!.runEditBench(view, host.edits, host.applyEdit));
    host.setRunning(false);
  } else if (params.get('bench') === 'city' && city) {
    host.setRunning(true);
    host.setBench(await benchMod!.runCityBench(view, city));
    host.setRunning(false);
  } else if (params.get('bench') === 'heavy') {
    host.setRunning(true);
    const { runHeavyBench } = await import('./heavy');
    const r = await runHeavyBench(view, host.edits, host.applyEdit);
    if (r.error) host.toast(r.error);
    host.setRunning(false);
  } else if (params.has('bench')) host.startBench();
}
