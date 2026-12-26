// The hero's pages were drawn when the site was built; their plugins (a table, a chart, a poll)
// left markers for the browser. This draws them as each page is shown, with the client plugins the
// tours use, so a page reads the same whether or not a tour has played. Loaded only for a page
// that has a marker.

import { hydrate, registerPlugin, type EditHost } from 'selfscribe/client';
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
  // A change a plugin makes here (a card saved on the board) makes the panel editable first,
  // then goes into its text; the editor loads only then.
  const edits: EditHost = {
    read: async (element, file) => (await import('./hero-live.ts')).liveEdits(panel).read(element, file),
    propose: async (element, request) => (await import('./hero-live.ts')).liveEdits(panel).propose(element, request),
  };
  // Opened from disk the engine cannot start (engine.ts), so a change could never be drawn: the
  // page stays as built and read-only.
  const fromDisk = location.protocol === 'file:';
  void hydrate(root, { only: [...HERO_PLUGINS], onError: () => undefined, ...(fromDisk ? {} : { edits }) });
}
