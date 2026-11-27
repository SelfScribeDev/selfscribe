// How to write a Selfscribe plugin, by example: days until (or since) a date.
//
// 1. Use it. Install this file from Manager › Plugins › Install a plugin…, then write in a
//    document:
//
//      ~~~ selfscribe
//      use markdown
//      block  ``` countdown ... ```  -> countdown  verbatim
//      ~~~
//      ```countdown
//      2026-12-25 Christmas
//      ```
//
//    The rule sends the block to the plugin named after the arrow. `verbatim` keeps the text
//    inside exactly as typed, so the plugin reads the lines you wrote.
//
// 2. What the engine does. It draws the block as <pre data-self-plugin="countdown">TEXT</pre>.
//    Every renderer shows that much, so the text still reads well in an export or on a site
//    without the plugin.
//
// 3. What the plugin adds. A plugin is one JavaScript module whose default export is an object:
//    - `name`: the word a rule writes after the arrow. Lowercase, one word, and not the name
//      of a built-in plugin.
//    - `title` and `summary`: what the Plugins list shows.
//    - `rules`: the rules a document needs, offered when someone adds the plugin.
//    - `examples`: sample text for the plugin's card, so people see it working.
//    - `css`: styles for what `hydrate` makes. Use `currentColor` and `color-mix` so it suits
//      light and dark pages.
//    - `hydrate(element)`: called with each drawn element in the app. Read its text, build
//      something better and put it in place. Build from the element's text alone, so the
//      document looks the same offline.
//
// 4. Try it. Change the `css` below, install the file again, and every countdown follows.
//
// More: docs/PLUGINS.md has settings, `create` for plugins with their own state, and the rest.

export default {
  name: "countdown",
  title: "Countdown",
  summary: "Days until a date, or since it: one date and a name per line.",
  rules: ["block  ``` countdown ... ```  -> countdown  verbatim"],
  examples: [{ title: "The holidays", body: "```countdown\n2026-12-25 Christmas\n2027-01-01 New year\n2026-01-01 This year began\n```" }],
  css: `
.self-countdown { display: flex; flex-wrap: wrap; gap: 10px; margin: 1em 0; font-family: var(--font-ui, system-ui, sans-serif); white-space: normal; }
.self-countdown div { min-width: 8em; padding: 12px 16px; border: 1px solid color-mix(in srgb, currentColor 15%, transparent); border-radius: 12px; }
.self-countdown b { display: block; font-size: 2em; line-height: 1.1; }
.self-countdown small { opacity: 0.7; }
`,
  hydrate(element) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const box = element.ownerDocument.createElement("div");
    box.className = "self-countdown";
    for (const line of (element.textContent || "").split("\n")) {
      const m = /^\s*(\d{4}-\d{2}-\d{2})\s*(.*)$/.exec(line);
      if (!m) continue;
      const days = Math.round((new Date(`${m[1]}T00:00:00`).getTime() - today.getTime()) / 86400000);
      const card = element.ownerDocument.createElement("div");
      const n = element.ownerDocument.createElement("b");
      n.textContent = String(Math.abs(days));
      const what = element.ownerDocument.createElement("small");
      what.textContent = `${days >= 0 ? "days until" : "days since"} ${m[2] || m[1]}`;
      card.append(n, what);
      box.append(card);
    }
    element.setAttribute("contenteditable", "false");
    element.replaceChildren(box);
  },
};
