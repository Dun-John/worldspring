// The notices over the map (`Toasts.svelte` shows them).
import type { Toast } from './Toasts.svelte';

export class ToastList {
  list = $state<Toast[]>([]);
  private next = 1;

  /** Shows a notice (`undo`: its Undo button); its id. */
  push = (text: string, undo?: () => void, more: Pick<Toast, 'action' | 'sticky' | 'ms'> = {}): number => {
    const id = this.next++;
    // (Notices that stay are kept when the others are trimmed.)
    // (The same words again replace the earlier notice.)
    this.list = [...this.list.filter((t) => t.sticky), ...this.list.filter((t) => !t.sticky && t.text !== text).slice(-3), { id, text, undo, ...more }];
    if (!more.sticky) setTimeout(() => this.dismiss(id), more.ms ?? (undo || more.action ? 8000 : 4000));
    return id;
  };

  dismiss = (id: number) => {
    this.list = this.list.filter((t) => t.id !== id);
  };
}
