/**
 * Built-in client plugin `mermaid` (04 §3, D49). The engine emits
 * `<pre class="mermaid" data-self-plugin="mermaid">BODY</pre>`; this renders BODY to SVG
 * with the optional `mermaid` peer, loaded lazily on the first marked element.
 */

import { inertFragment } from "./inert.js";
import { isObject, lazyPeer } from "./peer.js";
import type { ClientPlugin } from "./types.js";

/** The part of the Mermaid API this plugin uses (Mermaid >= 10). */
export interface MermaidApi {
  initialize(config: Record<string, unknown>): void;
  render(
    id: string,
    text: string,
    container?: Element,
  ): Promise<{ svg: string; bindFunctions?: (element: Element) => void }>;
}

export interface MermaidPluginOptions {
  /** How to load Mermaid. Default: `import('mermaid')`, resolved by the host's bundler or import map. */
  load?: () => Promise<unknown>;
  /**
   * Passed to `mermaid.initialize` over the defaults `{ startOnLoad: false,
   * securityLevel: 'strict' }`. Keys that could make a diagram fetch resources
   * (`themeCSS`, `fontFamily`, ...) are added to Mermaid's `secure` list so that
   * `%%{init}%%` directives inside a document cannot set them.
   */
  config?: Record<string, unknown>;
  /**
   * Per-render configuration merged over `config` (for example a theme that follows the
   * page's colours). Called before each diagram; Mermaid is re-initialised only when the
   * result differs from the previous one. The `secure` list always applies.
   */
  configure?: (element: Element) => Record<string, unknown> | undefined;
}

const SECURE_KEYS = [
  "secure",
  "securityLevel",
  "startOnLoad",
  "maxTextSize",
  "maxEdges",
  "suppressErrorRendering",
  "dompurifyConfig",
  "themeCSS",
  "themeVariables",
  "fontFamily",
  "altFontFamily",
];

let renderCount = 0;

function isMermaid(m: unknown): m is MermaidApi {
  return isObject(m) && typeof m.initialize === "function" && typeof m.render === "function";
}

/** Create a Mermaid client plugin. `registerPlugin(createMermaidPlugin({...}))` replaces the default. */
export function createMermaidPlugin(options: MermaidPluginOptions = {}): ClientPlugin {
  const loadPeer = lazyPeer("mermaid", options.load ?? (() => import("mermaid")), isMermaid);
  let ready: Promise<MermaidApi> | undefined;
  // Mermaid keeps global state while rendering: one diagram at a time.
  let queue: Promise<unknown> = Promise.resolve();

  let applied: string | undefined;

  const initialize = (mermaid: MermaidApi, extra: Record<string, unknown> | undefined): void => {
    const key = JSON.stringify(extra ?? null);
    if (key === applied) return;
    applied = key;
    const config = { ...options.config, ...extra };
    const hostSecure = Array.isArray(config.secure) ? (config.secure as unknown[]).map(String) : [];
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      suppressErrorRendering: true,
      ...config,
      secure: [...new Set([...SECURE_KEYS, ...hostSecure])],
    });
  };

  const api = (): Promise<MermaidApi> => (ready ??= loadPeer());

  return {
    name: "mermaid",
    async hydrate(element) {
      const source = element.textContent ?? "";
      const mermaid = await api();
      const job = queue.then(() => {
        initialize(mermaid, options.configure?.(element));
        return renderInto(mermaid, element, source);
      });
      queue = job.catch(() => undefined);
      await job;
    },
  };
}

async function renderInto(mermaid: MermaidApi, element: Element, source: string): Promise<void> {
  const doc = element.ownerDocument;
  const id = `self-mermaid-${++renderCount}`;
  try {
    const { svg, bindFunctions } = await mermaid.render(id, source);
    const fragment = inertFragment(svg, doc);
    element.replaceChildren(fragment);
    element.classList.add("self-mermaid-rendered");
    bindFunctions?.(element);
  } finally {
    // Mermaid can leave its scratch container behind when a diagram fails to parse.
    for (const stray of [doc.getElementById(id), doc.getElementById(`d${id}`)]) {
      if (stray && !element.contains(stray)) stray.remove();
    }
  }
}

/** The default Mermaid plugin, registered by `selfscribe/client`. */
export const mermaidPlugin: ClientPlugin = createMermaidPlugin();
