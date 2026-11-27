/**
 * Client plugin registry and hydration (04 §2, D48).
 *
 * The built-in client plugins (`mermaid`, `math`) are part of the registry's initial
 * state, not registered by a side effect, so tree-shaking bundlers cannot drop them.
 */

import { mathPlugin } from "./math.js";
import { mermaidPlugin } from "./mermaid.js";
import { MissingPeerError } from "./peer.js";
import type { ClientPlugin, HydrateContext, HydrateOptions, HydrateResult } from "./types.js";

/** Attribute set on every element `hydrate()` handed to a plugin: `pending`, `done`, `error`, `missing`. */
export const HYDRATED_ATTR = "data-self-hydrated";
const MARKER_ATTR = "data-self-plugin";
const NAME = /^[A-Za-z][A-Za-z0-9_-]*$/;

const registry = new Map<string, ClientPlugin>([
  [mermaidPlugin.name, mermaidPlugin],
  [mathPlugin.name, mathPlugin],
]);

const warned = new Set<string>();

/** Clean-up functions plugins returned from `hydrate`, by element. */
const cleanups = new WeakMap<Element, () => void>();

function warnOnce(key: string, ...data: unknown[]): void {
  if (warned.has(key)) return;
  warned.add(key);
  console.warn(...data);
}

/**
 * Register a client plugin. A plugin with the same name (built-ins included) is replaced.
 * Returns a function that unregisters it (restoring nothing: the name is then unregistered).
 */
export function registerPlugin(plugin: ClientPlugin): () => void {
  if (!NAME.test(plugin.name)) throw new TypeError(`selfscribe: invalid plugin name '${plugin.name}'`);
  if (typeof plugin.hydrate !== "function") throw new TypeError(`selfscribe: plugin '${plugin.name}' has no hydrate()`);
  registry.set(plugin.name, plugin);
  return () => {
    if (registry.get(plugin.name) === plugin) registry.delete(plugin.name);
  };
}

/** Remove a plugin by name. Returns whether one was registered. */
export function unregisterPlugin(name: string): boolean {
  return registry.delete(name);
}

/**
 * Names of the registered client plugins, to pass as `ParseOptions.plugins` so the engine
 * emits `data-self-plugin` markers for them instead of unknown-target output (D48). Built-in
 * Rust plugins of the same name keep their own output; the names are harmless there.
 */
export function plugins(): string[] {
  return [...registry.keys()];
}

/** The plugin registered under `name`, if any. */
export function getPlugin(name: string): ClientPlugin | undefined {
  return registry.get(name);
}

/**
 * Find `[data-self-plugin]` elements in `root` (and `root` itself if it is one) and run the
 * matching client plugin once per element. Elements with no registered plugin are left
 * untouched and unmarked, so a later call after `registerPlugin` still picks them up.
 * Never rejects: failures leave the static engine output and are reported in the result.
 */
export async function hydrate(
  root: ParentNode = globalThis.document,
  options: HydrateOptions = {},
): Promise<HydrateResult> {
  const result: HydrateResult = { hydrated: [], failed: [] };
  if (root == null || typeof root.querySelectorAll !== "function") return result;
  const onError = options.onError ?? defaultOnError;
  const jobs: Promise<void>[] = [];

  for (const [element, claimer] of markedElements(root)) {
    if (element.hasAttribute(HYDRATED_ATTR)) continue;
    const name = claimer?.name ?? element.getAttribute(MARKER_ATTR) ?? "";
    if (options.only && !options.only.includes(name)) continue;
    const plugin = claimer ?? registry.get(name);
    if (!plugin) continue;
    // Marked before the plugin runs, so overlapping hydrate() calls never run it twice.
    element.setAttribute(HYDRATED_ATTR, "pending");
    const ctx: HydrateContext = options.edits ? { name, root, warnOnce, edits: options.edits } : { name, root, warnOnce };
    jobs.push(runOne(plugin, element, ctx, result, onError));
  }
  await Promise.all(jobs);
  return result;
}

async function runOne(
  plugin: ClientPlugin,
  element: Element,
  ctx: HydrateContext,
  result: HydrateResult,
  onError: NonNullable<HydrateOptions["onError"]>,
): Promise<void> {
  try {
    const cleanup = await plugin.hydrate(element, ctx);
    if (typeof cleanup === "function") cleanups.set(element, cleanup);
    element.setAttribute(HYDRATED_ATTR, "done");
    result.hydrated.push(element);
  } catch (error) {
    result.failed.push({ element, plugin: ctx.name, error });
    if (error instanceof MissingPeerError) {
      element.setAttribute(HYDRATED_ATTR, "missing");
      warnOnce(
        `peer:${error.peer}`,
        `selfscribe: optional peer '${error.peer}' could not be loaded; '${ctx.name}' blocks keep their static output.`,
        error.cause,
      );
      return;
    }
    element.setAttribute(HYDRATED_ATTR, "error");
    try {
      onError(element, error, ctx.name);
    } catch {
      // A host callback must not break hydration of the other elements.
    }
  }
}

/**
 * Keeps `cleanup` for `element`, run by `dispose()` like a registered plugin's: for hosts that
 * hydrate some elements themselves (plugins that are not registered, samples).
 */
export function keepCleanup(element: Element, cleanup: unknown): void {
  if (typeof cleanup === "function") cleanups.set(element, cleanup as () => void);
}

/**
 * Runs the clean-up functions of every hydrated element in `root` (and `root` itself) and
 * forgets them, so a later `hydrate()` draws those elements afresh. Hosts call it when they
 * remove or replace rendered output (a preview redrawn, a widget destroyed). Never throws.
 */
export function dispose(root: ParentNode | Element): number {
  let n = 0;
  const all: Element[] = typeof (root as ParentNode).querySelectorAll === "function" ? Array.from((root as ParentNode).querySelectorAll(`[${HYDRATED_ATTR}]`)) : [];
  if (isElement(root as ParentNode) && (root as Element).hasAttribute(HYDRATED_ATTR)) all.unshift(root as Element);
  for (const el of all) {
    const fn = cleanups.get(el);
    if (fn) {
      cleanups.delete(el);
      n++;
      try {
        fn();
      } catch (error) {
        console.warn("selfscribe: a plugin's clean-up failed", error, el);
      }
    }
    el.removeAttribute(HYDRATED_ATTR);
  }
  return n;
}

function defaultOnError(element: Element, error: unknown, plugin: string): void {
  console.warn(`selfscribe: client plugin '${plugin}' failed; static output kept.`, error, element);
}

/**
 * Marked elements, then the elements selector plugins claim (D84), as `[element, claimer]`;
 * the claimer is `undefined` for a marker (its plugin is looked up by name).
 */
function markedElements(root: ParentNode): [Element, ClientPlugin | undefined][] {
  const found: [Element, ClientPlugin | undefined][] = Array.from(root.querySelectorAll(`[${MARKER_ATTR}]`), (e) => [e, undefined]);
  if (isElement(root) && root.hasAttribute(MARKER_ATTR)) found.unshift([root, undefined]);
  for (const plugin of registry.values()) {
    if (!plugin.selector) continue;
    let claimed: Element[];
    try {
      claimed = Array.from(root.querySelectorAll(plugin.selector));
      if (isElement(root) && root.matches(plugin.selector)) claimed.unshift(root);
    } catch {
      continue; // an invalid selector claims nothing
    }
    for (const el of claimed) if (!el.hasAttribute(MARKER_ATTR)) found.push([el, plugin]);
  }
  return found;
}

/**
 * True when block HTML needs `hydrate()` (D84): it holds a `data-self-plugin` marker, or the
 * `hint` of a registered selector plugin. Hosts that mount blocks lazily ask it per block.
 */
export function needsHydration(html: string): boolean {
  if (html.includes(MARKER_ATTR)) return true;
  for (const plugin of registry.values()) if (plugin.hint && html.includes(plugin.hint)) return true;
  return false;
}

function isElement(node: ParentNode): node is Element {
  return (node as Node).nodeType === 1;
}
