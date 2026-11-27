/**
 * Built-in client plugin `math` (04 §3, D49). The engine emits
 * `<span class="self-math" data-self-plugin="math">TEX</span>` (inline) and
 * `<div class="self-math self-math-display" data-self-plugin="math">TEX</div>` (display); this
 * typesets TEX with the optional `katex` peer, loaded lazily on the first marked element.
 */

import { isObject, lazyPeer } from "./peer.js";
import type { ClientPlugin } from "./types.js";

/** The part of the KaTeX API this plugin uses (KaTeX >= 0.16). */
export interface KatexApi {
  render(tex: string, element: HTMLElement, options?: Record<string, unknown>): void;
}

export interface MathPluginOptions {
  /** How to load KaTeX. Default: `import('katex')`, resolved by the host's bundler or import map. */
  load?: () => Promise<unknown>;
  /**
   * KaTeX options over the defaults `{ output: 'mathml', throwOnError: false,
   * trust: false }`. MathML output needs no stylesheet; a host that includes
   * `katex/dist/katex.min.css` can pass `{ output: 'htmlAndMathml' }`. `displayMode`
   * always comes from the element (`.self-math-display`).
   */
  katex?: Record<string, unknown>;
}

function isKatex(m: unknown): m is KatexApi {
  return isObject(m) && typeof m.render === "function";
}

/** Create a math client plugin. `registerPlugin(createMathPlugin({...}))` replaces the default. */
export function createMathPlugin(options: MathPluginOptions = {}): ClientPlugin {
  const loadPeer = lazyPeer("katex", options.load ?? (() => import("katex")), isKatex);
  return {
    name: "math",
    async hydrate(element) {
      const tex = element.textContent ?? "";
      const katex = await loadPeer();
      katex.render(tex, element as HTMLElement, {
        output: "mathml",
        throwOnError: false,
        trust: false,
        ...options.katex,
        displayMode: element.classList.contains("self-math-display"),
      });
    },
  };
}

/** The default math plugin, registered by `selfscribe/client`. */
export const mathPlugin: ClientPlugin = createMathPlugin();
