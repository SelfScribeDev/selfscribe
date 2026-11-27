/**
 * Plugin modules (v1.6): the one shape a third-party plugin file has, wherever it is loaded
 * (the editor's Manager and plugins folder, a website, an Obsidian plugin). A module's default
 * export is a {@link PluginModule}; {@link definePlugin} types it, {@link pluginFromModule}
 * checks it and makes the catalog entry, {@link registerPlugins} registers catalog entries in
 * a page (after server rendering, for example). See docs/PLUGINS.md.
 */

import { registerPlugin, type ClientPlugin, type HydrateContext } from "selfscribe/client";
import { catalog, isBuiltinPlugin } from "./catalog.js";
import type { CreateContext, PluginExample, PluginHost, PluginInfo, PluginSetting, PluginSettings } from "./types.js";

/** What a plugin file's default export says. */
export interface PluginModule {
  /** Lower-case letters, digits and `-`; not a built-in plugin's name. */
  name: string;
  title?: string;
  /** One line for the Manager card. */
  summary?: string;
  description?: string;
  /** Rule lines a document adds; one must make the name (`-> NAME`). */
  rules: readonly string[];
  examples?: readonly PluginExample[];
  settings?: readonly PluginSetting[];
  /** A lucide icon name (`map`, `music`); a puzzle piece when absent. */
  icon?: string;
  /** CSS added to the page once. */
  css?: string;
  /** The plugin's own version (`1.2.0`), shown in the Manager so people know what they have. */
  version?: string;
  /**
   * The hosts it contacts (`tile.openstreetmap.org`), said before it is installed and on its
   * card. Leave it out for a plugin that stays offline, as most should.
   */
  network?: string | readonly string[];
  /** Who made the libraries inside, and their licences (shown on the plugin's page). */
  credits?: string;
  /** Draws one element; may return a clean-up function (see `dispose` in selfscribe/client). */
  hydrate?: (element: Element, ctx: HydrateContext) => void | (() => void) | Promise<void | (() => void)>;
  /** Instead of `hydrate`: builds the client half from the user's settings. */
  create?: (ctx: CreateContext) => ClientPlugin;
}

/** Types a plugin module (it returns its argument). */
export function definePlugin<T extends PluginModule>(plugin: T): T {
  return plugin;
}

const NAME = /^[a-z][a-z0-9-]{1,39}$/;
const text = (v: unknown, fallback = ""): string => (typeof v === "string" ? v.trim() : fallback);

/**
 * Checks a module's default export and makes its catalog entry. Throws an `Error` whose
 * message says what is wrong, in words for the person installing it.
 */
export function pluginFromModule(input: unknown, file: string): PluginInfo {
  const mod = (input ?? {}) as Partial<Record<keyof PluginModule, unknown>>;
  const name = text(mod.name);
  if (!NAME.test(name)) throw new Error(`${file}: "name" must be lower-case letters, digits and "-" (like "countdown")`);
  if (isBuiltinPlugin(name)) throw new Error(`${file}: "${name}" is the name of a built-in plugin`);
  const rules = Array.isArray(mod.rules) ? mod.rules.filter((r): r is string => typeof r === "string" && r.trim() !== "") : [];
  if (rules.length === 0) throw new Error(`${file}: "rules" must list at least one rule line, like "block \`\`\` ${name} ... \`\`\` -> ${name} verbatim"`);
  if (!rules.some((r) => new RegExp(`->\\s*${name}\\b`).test(r))) throw new Error(`${file}: one of the rules must end in "-> ${name}", so documents can use the plugin`);
  if (typeof mod.hydrate !== "function" && typeof mod.create !== "function") throw new Error(`${file}: export "hydrate(element)" or "create()"`);
  const examples = (Array.isArray(mod.examples) ? mod.examples : []).filter((e): e is PluginExample => !!e && typeof (e as PluginExample).title === "string" && typeof (e as PluginExample).body === "string");
  const settings = (Array.isArray(mod.settings) ? mod.settings : []) as PluginSetting[];
  const css = text(mod.css);
  const hydrate = mod.hydrate as PluginModule["hydrate"];
  const create = mod.create as PluginModule["create"];
  const title = text(mod.title, name);
  const version = text(mod.version);
  const hosts = (typeof mod.network === "string" ? [mod.network] : Array.isArray(mod.network) ? mod.network : [])
    .filter((h): h is string => typeof h === "string" && /^[a-z0-9.-]+$/i.test(h.trim()))
    .map((h) => h.trim().toLowerCase());
  return {
    name,
    title,
    summary: text(mod.summary, `${title}, installed from ${file}.`),
    description: text(mod.description, text(mod.summary, "")),
    category: "yours",
    icon: text(mod.icon, "puzzle"),
    rules,
    examples: examples.length > 0 ? examples : [{ title, body: `\`\`\`${name}\n\n\`\`\`` }],
    settings,
    enabledByDefault: true,
    requires: hosts.length > 0 ? { network: true } : {},
    ...(version ? { version } : {}),
    ...(hosts.length > 0 ? { reaches: hosts } : {}),
    credits: [text(mod.credits), `Installed from ${file}${version ? ` (version ${version})` : ""}.`].filter(Boolean).join(" "),
    source: "user",
    create: (ctx) => {
      // The plugin's own styles, once per page (and in the shadow roots of samples: the id
      // starts with self-plugin, which the hosts' style mirrors copy).
      const addCss = (element: Element): void => {
        const doc = element.ownerDocument;
        if (!css || doc.getElementById(`self-plugin-user-${name}`)) return;
        const style = doc.createElement("style");
        style.id = `self-plugin-user-${name}`;
        style.textContent = css;
        doc.head.append(style);
      };
      if (create) {
        const client = create(ctx);
        return { ...client, name, hydrate: (element, hctx) => (addCss(element), client.hydrate(element, hctx)) };
      }
      return {
        name,
        hydrate(element, hctx) {
          addCss(element);
          return (hydrate as NonNullable<PluginModule["hydrate"]>)(element, hctx);
        },
      };
    },
  };
}

/**
 * Registers catalog entries' client halves in this page, so `hydrate()` draws them: all the
 * built-ins by default, or the ones named in `only`, plus every plugin in `extra` (your own;
 * `only` limits the built-ins). Returns the names registered, which are also the `plugins`
 * option to parse with, so server and page agree. Undo with the returned `off`.
 */
export function registerPlugins(
  options: { only?: readonly string[]; extra?: readonly PluginInfo[]; settings?: Record<string, PluginSettings>; host?: PluginHost } = {},
): { names: string[]; off: () => void } {
  const extra = options.extra ?? [];
  const builtins = catalog.filter((p) => (!options.only || options.only.includes(p.name)) && !extra.some((x) => x.name === p.name));
  const entries = [...builtins, ...extra];
  const offs: (() => void)[] = [];
  for (const p of entries) offs.push(registerPlugin(p.create({ settings: options.settings?.[p.name] ?? {}, host: options.host ?? {} })));
  return { names: entries.map((p) => p.name), off: () => offs.forEach((f) => f()) };
}
