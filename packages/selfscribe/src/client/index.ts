/**
 * `selfscribe/client`: the browser half of Selfscribe (spec 04 §2, §4, §5).
 *
 * - `registerPlugin` / `plugins` / `hydrate`: client plugins enhance the engine's
 *   `data-self-plugin` markers after render. Built-ins: `mermaid` and `math`, whose optional
 *   peers (`mermaid`, `katex`) are imported only when a matching marker is present.
 * - `bind` / `collect`: fill and read `input=` controls, keyed by label text.
 *
 * No Node-only imports, no network access of its own: only packages the host installed
 * are imported, and a document can only name a registered plugin.
 */

export { registerPlugin, unregisterPlugin, plugins, getPlugin, hydrate, dispose, keepCleanup, needsHydration, HYDRATED_ATTR } from "./registry.js";
export { bind, collect, formControls } from "./forms.js";
export { createMermaidPlugin, mermaidPlugin } from "./mermaid.js";
export type { MermaidApi, MermaidPluginOptions } from "./mermaid.js";
export { createMathPlugin, mathPlugin } from "./math.js";
export type { KatexApi, MathPluginOptions } from "./math.js";
export { MissingPeerError, lazyPeer } from "./peer.js";
export { inertFragment, stripExternalRefs } from "./inert.js";
export { buildDom } from "./tree.js";
export type { BuildOptions } from "./tree.js";
export type {
  ClientPlugin,
  EditHost,
  EditRequest,
  RecordOp,
  RecordRequest,
  SourceChange,
  FormControl,
  FormValue,
  FormValues,
  HydrateContext,
  HydrateOptions,
  HydrateResult,
} from "./types.js";
