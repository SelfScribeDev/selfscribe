// The hero's pages were drawn when the site was built; their plugins (a table, a chart, a poll)
// left markers for the browser. This draws them as each page is shown, with the client plugins the
// tours use, so a page reads the same whether or not a tour has played. Loaded only for a page
// that has a marker.

import { hydrate, registerPlugin } from 'selfscribe/client';
import { catalog, readPlugin } from 'selfscribe-plugins';

/** The client plugins the hero's tours use. */
export const HERO_PLUGINS = ['view', 'chart', 'flow', 'poll', 'until', 'progress'] as const;

let registered = false;
export function registerHeroPlugins(): void {
  if (registered) return;
  registered = true;
  for (const info of catalog) {
    if (!(HERO_PLUGINS as readonly string[]).includes(info.name)) continue;
    const { settings } = readPlugin(info, () => null);
    try {
      registerPlugin(info.create({ settings, host: {} }));
    } catch (error) {
      console.warn(`selfscribe: plugin '${info.name}' failed to start`, error);
    }
  }
}

const drawn = new WeakSet<ShadowRoot>();

/** Draws the plugins of a panel's page, once. */
export function drawPanel(panel: HTMLElement): void {
  const root = panel.querySelector<HTMLElement>('.demo-out .preview-host')?.shadowRoot;
  if (!root || drawn.has(root)) return;
  drawn.add(root);
  registerHeroPlugins();
  void hydrate(root, { only: [...HERO_PLUGINS], onError: () => undefined });
}
