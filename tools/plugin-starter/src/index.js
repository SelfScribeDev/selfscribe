// A clock for a city: write the city's time zone in a `clock` block.
//
//   ~~~ selfscribe
//   use markdown
//   block  ``` clock ... ```  -> clock  verbatim
//   ~~~
//   ```clock
//   Europe/Lisbon
//   ```

/**
 * The shape of a Selfscribe plugin (docs/PLUGINS.md, "Reference"). Editors that read JSDoc check
 * the object below against it.
 *
 * @typedef {object} HydrateContext
 * @property {string} name The plugin's name.
 * @property {ParentNode} root The part of the page being drawn.
 * @property {(key: string, ...data: unknown[]) => void} warnOnce A console warning, once per key.
 * @property {object} [edits] Where the document can be edited: propose a change to its text.
 *
 * @typedef {object} PluginSetting
 * @property {string} key
 * @property {string} label
 * @property {"bool" | "text" | "list" | "choice"} kind
 * @property {unknown} default
 *
 * @typedef {object} SelfscribePlugin
 * @property {string} name The name documents use after `->` (lower case, digits and `-`).
 * @property {string} [title] Shown on the Manager's card.
 * @property {string} [summary] One line under the title.
 * @property {string[]} rules Rule lines "Add to this document" writes; one must make `name`.
 * @property {{ title: string, body: string }[]} [examples] Snippets for the plugin's page.
 * @property {string} [css] CSS added to the page once.
 * @property {string} [version] The plugin's own version, shown in the Manager.
 * @property {string[]} [network] The hosts it contacts, if it goes online.
 * @property {string} [credits] The libraries inside and their licences.
 * @property {PluginSetting[]} [settings] Choices people make in the Manager.
 * @property {(element: HTMLElement, ctx: HydrateContext) => void | (() => void) | Promise<void | (() => void)>} [hydrate]
 *   Draws one element; may return a function that cleans up.
 * @property {(ctx: { settings: Record<string, unknown>, host: object }) => { name: string, hydrate: SelfscribePlugin["hydrate"] }} [create]
 *   Instead of `hydrate`: builds it from the settings people chose.
 */

/** @type {SelfscribePlugin} */
export default {
  name: "clock",
  title: "Clock",
  summary: "The time now in a city, from its time zone (Europe/Lisbon).",
  rules: ["block  ``` clock ... ```  -> clock  verbatim"],
  examples: [{ title: "Lisbon and Tokyo", body: "```clock\nEurope/Lisbon\nAsia/Tokyo\n```" }],
  css: `
.selfx-clock { display: flex; flex-wrap: wrap; gap: 10px; margin: 1em 0; font-family: var(--font-ui, system-ui, sans-serif); white-space: normal; }
.selfx-clock div { padding: 10px 14px; border: 1px solid var(--doc-border, color-mix(in srgb, currentColor 15%, transparent)); border-radius: 10px; }
.selfx-clock b { display: block; font-size: 1.6em; font-variant-numeric: tabular-nums; }
.selfx-clock small { opacity: 0.7; }
`,
  hydrate(element) {
    const doc = element.ownerDocument;
    const zones = (element.textContent || "").split("\n").map((l) => l.trim()).filter(Boolean);
    const box = doc.createElement("div");
    box.className = "selfx-clock";
    const cards = zones.map((zone) => {
      const card = doc.createElement("div");
      const time = doc.createElement("b");
      const name = doc.createElement("small");
      name.textContent = zone.replace(/^.*\//, "").replace(/_/g, " ");
      card.append(time, name);
      box.append(card);
      return { zone, time };
    });
    const tick = () => {
      for (const c of cards) {
        try {
          c.time.textContent = new Date().toLocaleTimeString("en-GB", { timeZone: c.zone, hour: "2-digit", minute: "2-digit" });
        } catch {
          c.time.textContent = "?";
        }
      }
    };
    tick();
    const timer = setInterval(tick, 30_000);
    element.setAttribute("contenteditable", "false");
    element.replaceChildren(box);
    // The app calls this when the block is thrown away.
    return () => clearInterval(timer);
  },
};
