// The tags (`<self-tikz>`, `<self-flow>`, `<self-block>`): each reads the text written in it,
// or the file its `src` names, and draws it in its own place.

import type { ClientPlugin } from 'selfscribe/client';
import { mountBlock, type Mounted } from './mount.js';
import { readSource } from './source.js';

/** What a tag's element offers a page's own script. */
export interface SelfElement extends HTMLElement {
  /** The text drawn (after changes made by hand); set it to draw another. */
  value: string;
  /** Resolves when the first drawing has been started (the text read, the plugin made). */
  readonly ready: Promise<void>;
}

export interface ElementOptions {
  /** The plugin for this element: made once it is in the page, from its attributes. */
  plugin(el: HTMLElement): ClientPlugin | Promise<ClientPlugin>;
  /** Attributes that draw the element again when they change (besides `src`). */
  attributes?: readonly string[];
}

/** Runs `fn` once the page's HTML has been read: a tag's text is all there by then. */
function whenParsed(doc: Document, fn: () => void): void {
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', fn, { once: true });
  else fn();
}

let styled = false;
function baseStyle(doc: Document): void {
  if (styled || !doc.head) return;
  styled = true;
  const style = doc.createElement('style');
  style.setAttribute('data-selfscribe-embed', '');
  style.textContent = 'self-tikz,self-flow,self-block,self-doc{display:block}self-flow[editor]{position:relative;height:32rem;overflow:auto}';
  doc.head.prepend(style);
}

/** Defines the tag `tag`, once (a second script on the same page changes nothing). */
export function defineElement(tag: string, options: ElementOptions): void {
  if (typeof customElements === 'undefined' || customElements.get(tag)) return;
  const watched = ['src', ...(options.attributes ?? [])];

  class Embed extends HTMLElement implements SelfElement {
    static observedAttributes = watched;
    #text: string | null = null;
    #mounted: Mounted | null = null;
    #started = false;
    #done!: () => void;
    readonly ready = new Promise<void>((resolve) => (this.#done = resolve));

    connectedCallback(): void {
      if (this.#started) return;
      this.#started = true;
      baseStyle(this.ownerDocument);
      whenParsed(this.ownerDocument, () => void this.#start());
    }

    attributeChangedCallback(): void {
      if (this.#mounted) void this.#start();
    }

    get value(): string {
      return this.#mounted?.text ?? this.#text ?? readSource(this);
    }

    set value(text: string) {
      this.#text = text;
      if (this.#mounted) this.#mounted.update(text);
      else if (this.#started) void this.#start();
    }

    async #start(): Promise<void> {
      try {
        const src = this.getAttribute('src');
        if (src) {
          const res = await fetch(src);
          if (!res.ok) throw new Error(`${src}: ${res.status}`);
          this.#text = await res.text();
        } else {
          // Read once: after the first drawing the tag holds the drawing, not the text.
          this.#text ??= readSource(this);
        }
        const plugin = await options.plugin(this);
        // Drawn again for a changed attribute: what the reader changed by hand is kept.
        if (!src && this.#mounted) this.#text = this.#mounted.text;
        this.#mounted?.destroy();
        this.#mounted = mountBlock(plugin, this, this.#text, {
          editable: this.hasAttribute('editable') || this.hasAttribute('editor'),
          whole: this.hasAttribute('editor'),
        });
      } catch (e) {
        console.warn(`selfscribe: <${tag}> could not be drawn`, e);
      } finally {
        this.#done();
      }
    }
  }

  customElements.define(tag, Embed);
}
