// Any one block of the Selfscribe catalog in any page: charts, mind maps, timelines, music,
// Graphviz, Mermaid, QR codes, chess boards and the rest, named by `type`.
//
//   <script type="module" src="…/block.js"></script>
//   <self-block type="chart">
//     bar "Visitors"
//     Mon 12
//     Tue 19
//   </self-block>
//
// A plugin's settings are attributes of the tag (`<self-block type="tikz" theme="blueprint">`).
// What a block needs to draw (KaTeX, Mermaid…) is fetched from beside this file when first used.

import { catalog, loadPluginTexts, type PluginInfo, type PluginSettings } from 'selfscribe-plugins/core';
import { defineElement } from './element.js';
import { mountBlock, type Mounted, type MountOptions } from './mount.js';

export type { Mounted, MountOptions } from './mount.js';
export type { SelfElement } from './element.js';

/** The catalog entry drawn for `type`: a plugin's own name or another name it is written with. */
function infoOf(type: string): PluginInfo | undefined {
  const name = type.trim().toLowerCase();
  return catalog.find((p) => p.name === name || (p.aliases ?? []).includes(name));
}

/**
 * The kinds of block there are, with a line about each and an example of its text. The
 * examples are fetched when this is first called: drawing a block does not need them.
 */
export async function blockTypes(): Promise<{ type: string; title: string; summary: string; example: string }[]> {
  await loadPluginTexts();
  return catalog
    .filter((p) => !p.claims)
    .map((p) => ({ type: p.name, title: p.title, summary: p.summary, example: p.examples[0]?.body ?? '' }));
}

/** A plugin's settings from what a page wrote (attributes or an object of strings). */
function settingsOf(info: PluginInfo, given: Readonly<Record<string, string | boolean | string[]>>): PluginSettings {
  const out: PluginSettings = {};
  for (const s of info.settings) {
    const v = given[s.key];
    if (v === undefined) continue;
    if (typeof v !== 'string') out[s.key] = v;
    else if (s.kind === 'bool') out[s.key] = !/^(off|false|no|0)$/i.test(v.trim());
    else if (s.kind === 'list') out[s.key] = v.split(/[\s,]+/).filter(Boolean);
    else out[s.key] = v;
  }
  return out;
}

export interface BlockOptions extends MountOptions {
  /** The plugin's settings, by key (see `blockTypes()` and the catalog in the app's Plugins page). */
  settings?: Readonly<Record<string, string | boolean | string[]>>;
}

/**
 * Draws one block of kind `type` inside `target`. Throws for a kind there is none of.
 */
export function mountBlockOf(type: string, target: Element, source: string, options: BlockOptions = {}): Mounted {
  const info = infoOf(type);
  if (!info) throw new Error(`selfscribe: there is no block called "${type}"`);
  const plugin = info.create({ settings: settingsOf(info, options.settings ?? {}), host: {} });
  // Drawn under the name the catalog knows it by, whichever name the page used.
  return mountBlock({ ...plugin, name: info.name }, target, source, options);
}

defineElement('self-block', {
  attributes: ['type'],
  plugin: (el) => {
    const type = el.getAttribute('type') ?? '';
    const info = infoOf(type);
    if (!info) throw new Error(`there is no block called "${type}"; write type="chart", type="mindmap"…`);
    const given: Record<string, string> = {};
    for (const a of Array.from(el.attributes)) given[a.name] = a.value;
    const plugin = info.create({ settings: settingsOf(info, given), host: {} });
    return { ...plugin, name: info.name };
  },
});
