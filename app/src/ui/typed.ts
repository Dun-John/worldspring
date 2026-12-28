// Text typed in a form whose fields save on change (when they lose focus): what is typed and not
// yet saved is kept here, so the form can save it before it shows another entry or goes away. The
// browser says nothing of a field left any other way.

type Field = HTMLInputElement | HTMLTextAreaElement;

export class Typed {
  private pending: { el: Field; save: () => void } | null = null;

  /** A field's handler, for both its `oninput` and its `onchange`. `save` must hold on its own to
   * the entry it is about: it can run once another one shows. */
  field(save: (value: string) => void) {
    return (e: Event) => {
      const el = e.currentTarget as Field;
      const { value } = el;
      if (e.type === 'change') {
        if (this.pending?.el === el) this.pending = null;
        return save(value);
      }
      if (this.pending && this.pending.el !== el) this.flush();
      this.pending = { el, save: () => save(value) };
    };
  }

  /** Save what is typed and not saved yet. */
  flush = () => {
    const p = this.pending;
    this.pending = null;
    p?.save();
  };

  /** Forget it (its entry is deleted). */
  drop() {
    this.pending = null;
  }
}
