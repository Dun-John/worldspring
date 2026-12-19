// The sketch's quick preview: a small world made in a worker from the strokes as they stand,
// a moment after the last change (later strokes win).
import type { PreviewReply, PreviewRequest } from './preview.worker';

export interface SketchPreviewHost {
  /** Whether a preview still wanted (sketching): answers that come after are dropped. */
  live(): boolean;
  /** The world to preview, with the strokes as they stand, as JSON. */
  worldJson(): string;
  status(text: string): void;
  shown(r: Extract<PreviewReply, { ok: true }>): void;
}

export class SketchPreview {
  private worker: Worker | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private id = 0;

  constructor(private readonly host: SketchPreviewHost) {}

  /** A quick preview of the world the current strokes make, soon (later strokes win). */
  request(delay = 250) {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      if (!this.worker) {
        this.worker = new Worker(new URL('./preview.worker.ts', import.meta.url), { type: 'module' });
        this.worker.onmessage = (e: MessageEvent<PreviewReply>) => {
          const r = e.data;
          if (r.id !== this.id || !this.host.live()) return;
          if (!r.ok) {
            this.host.status(`Preview failed: ${r.error}`);
            return;
          }
          this.host.shown(r);
          this.host.status(`Preview updated (${(r.ms / 1000).toFixed(1)} s); the world has far more detail.`);
        };
      }
      const worldJson = this.host.worldJson();
      const request: PreviewRequest = { id: ++this.id, worldJson, width: 320 };
      this.host.status('Updating preview…');
      this.worker.postMessage(request);
    }, delay);
  }

  /** No more previews: the one waiting is dropped and the worker ends. */
  stop() {
    if (this.timer) clearTimeout(this.timer);
    this.worker?.terminate();
    this.worker = null;
  }
}
