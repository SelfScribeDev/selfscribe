// A map of places, drawn with Leaflet (https://leafletjs.com) and OpenStreetMap tiles.
//
//   ~~~ selfscribe
//   use markdown
//   block  ``` map ... ```  -> map  verbatim
//   ~~~
//   ```map
//   Café on the pier, 38.7075, -9.1364
//   The market, 38.7131, -9.1453
//   ```
//
// What this example shows, beyond the clock in tools/plugin-starter:
// - a library from npm (Leaflet), bundled into the one file the app installs;
// - the library's own CSS, added to the page with the plugin's (`css`);
// - pictures from the web (the map tiles): the desktop app allows https pictures, a website
//   has to allow them in its Content-Security-Policy (`img-src https:`);
// - clean-up: the map is removed when the block goes (`hydrate` returns a function);
// - text that still reads without the plugin: the engine's output is the list of places.

import L from "leaflet";
import leafletCss from "leaflet/dist/leaflet.css?raw";
import { parseMap } from "./parse.js";

/** @typedef {import("./parse.js").MapSpec} MapSpec */

export default {
  name: "map",
  title: "Map",
  summary: "Places on a map, from their names and positions (OpenStreetMap).",
  version: "1.0.0",
  // The map tiles are pictures from this host: said before the plugin is installed.
  network: ["tile.openstreetmap.org"],
  credits: "Leaflet (BSD 2-Clause); map data © OpenStreetMap contributors (ODbL).",
  rules: ["block  ``` map ... ```  -> map  verbatim"],
  examples: [
    {
      title: "Two places in Lisbon",
      body: "```map\nCafé on the pier, 38.7075, -9.1364\nThe market, 38.7131, -9.1453\n```",
    },
  ],
  // Leaflet's stylesheet (its markers are drawn as circles, so it needs none of its pictures).
  css: `${leafletCss}
.selfx-map { height: 320px; margin: 1em 0; border-radius: 10px; overflow: hidden; }
.selfx-map-note { margin: 0.25em 0 1em; font: 0.85em var(--font-ui, system-ui, sans-serif); opacity: 0.75; }
`,
  /**
   * @param {HTMLElement} element The engine's `<pre data-self-plugin="map">` with the block's text.
   * @returns {(() => void) | void}
   */
  hydrate(element) {
    const doc = element.ownerDocument;
    /** @type {MapSpec} */
    const spec = parseMap(element.textContent || "");
    if (spec.places.length === 0 && !spec.center) return; // nothing to draw: the text stays
    const box = doc.createElement("div");
    box.className = "selfx-map";
    // A region (the map has its own zoom buttons), named after its places.
    box.setAttribute("role", "region");
    box.setAttribute("aria-label", `Map of ${spec.places.map((p) => p.name).join(", ") || "a place"}`);
    element.setAttribute("contenteditable", "false");
    element.replaceChildren(box);
    if (spec.skipped.length > 0) {
      const note = doc.createElement("p");
      note.className = "selfx-map-note";
      note.textContent = `Not on the map (a name, then latitude and longitude): ${spec.skipped.join("; ")}`;
      element.append(note);
    }

    const map = L.map(box, { scrollWheelZoom: false, attributionControl: true });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);
    const points = spec.places.map((p) => {
      // Document text never goes into HTML: Leaflet treats a string as markup, so the name
      // travels as a text node (a place called `<img onerror=…>` stays those characters).
      const label = doc.createElement("span");
      label.textContent = p.name;
      L.circleMarker([p.lat, p.lng], { radius: 7, weight: 2 }).addTo(map).bindTooltip(label, { permanent: spec.places.length <= 4 });
      return /** @type {[number, number]} */ ([p.lat, p.lng]);
    });
    const frame = () => {
      if (spec.center) map.setView(spec.center, spec.zoom ?? 14);
      else if (points.length === 1) map.setView(points[0], spec.zoom ?? 15);
      else map.fitBounds(points, { padding: [30, 30] });
    };
    // A block drawn before it is on screen has no size yet: frame the places once it has one,
    // and measure again whenever it changes.
    let framed = false;
    const seen = new ResizeObserver(() => {
      if (box.clientWidth === 0) return;
      map.invalidateSize();
      if (!framed) {
        framed = true;
        frame();
      }
    });
    seen.observe(box);
    if (box.clientWidth > 0) {
      framed = true;
      frame();
    }

    // The app calls this when the block is thrown away.
    return () => {
      seen.disconnect();
      map.remove();
    };
  },
};
