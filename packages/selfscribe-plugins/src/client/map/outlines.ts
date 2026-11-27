/**
 * Outlines on a map (D257), shared by the `map` block and a data view drawn `as map`: a
 * country's or region's shape as a feature to draw, and the quiet line that offers the pack
 * when the reader does not have it yet. Nothing here goes to the network: Get asks the host.
 */

import { h } from "../dom.js";
import type { Feature } from "./render.js";
import { forgetShapes, getPack, packInfo, simplified, sizeText, type PackName, type ShapeEntry } from "./shapes.js";
import type { LatLng } from "./geo.js";

/** A shape as a feature: its box for fitting, its rings simplified for each zoom it is drawn at. */
export function outlineFeature(e: ShapeEntry, key: string, label: string, color: string, extra: Partial<Feature> = {}): Feature {
  const cache = new Map<number, LatLng[][]>();
  return {
    key,
    kind: "outline",
    label,
    color,
    points: homeBox(e),
    extent: [
      [e.box[0], e.box[1]],
      [e.box[2], e.box[3]],
    ],
    rings: e.rings,
    simplify: (z) => {
      let r = cache.get(z);
      if (!r) {
        r = simplified(e, z);
        cache.set(z, r);
      }
      return r;
    },
    ...extra,
  };
}

/**
 * The box a map fits for a shape: its largest part and the parts near it, so France fits
 * France and Corsica, not French Guiana too. Far parts are still drawn, just not fitted.
 */
export function homeBox(e: ShapeEntry): LatLng[] {
  type Box = [number, number, number, number];
  const boxOf = (r: readonly LatLng[]): Box => r.reduce<Box>((b, [la, ln]) => [Math.min(b[0], la), Math.min(b[1], ln), Math.max(b[2], la), Math.max(b[3], ln)], [90, 180, -90, -180]);
  const areaOf = (r: readonly LatLng[]) => Math.abs(r.reduce((t, [la, ln], i) => { const [nla, nln] = r[(i + 1) % r.length]!; return t + ln * nla - nln * la; }, 0));
  const rings = e.rings.filter((r) => r.length > 2);
  if (rings.length < 2) return [[e.box[0], e.box[1]], [e.box[2], e.box[3]]];
  const main = rings.reduce((m, r) => (areaOf(r) > areaOf(m) ? r : m));
  const mb = boxOf(main);
  const reach = Math.max(mb[2] - mb[0], mb[3] - mb[1], 4);
  let b: Box = mb;
  for (const r of rings) {
    const rb = boxOf(r);
    const near = rb[0] < mb[2] + reach && rb[2] > mb[0] - reach && rb[1] < mb[3] + reach && rb[3] > mb[1] - reach;
    if (near) b = [Math.min(b[0], rb[0]), Math.min(b[1], rb[1]), Math.max(b[2], rb[2]), Math.max(b[3], rb[3])];
  }
  return [[b[0], b[1]], [b[2], b[3]]];
}

/** What a map would draw if the reader had a pack: the pack, and the names that need it. */
export interface Wanted {
  pack: PackName;
  names: string[];
}

/** "Portugal's outline", "Portugal's and Spain's outlines", "Portugal's and 3 other outlines". */
export function outlinesOf(names: readonly string[]): { text: string; many: boolean } {
  const [a, b] = names;
  if (names.length <= 1) return { text: `${a ?? "The"}'s outline`, many: false };
  if (names.length === 2) return { text: `${a}'s and ${b}'s outlines`, many: true };
  return { text: `${a}'s and ${names.length - 1} other outlines`, many: true };
}

const PACK_WORDS: Record<PackName, string> = { countries: "the country shapes", regions: "the region shapes" };

/**
 * The line under a map for the packs it would use and the reader does not have: "Portugal's
 * outline needs the country shapes (1.1 MB)" and Get. Where the page cannot get packs (no host
 * answers: an exported page; or it cannot be changed), it says the outline is not included.
 * `onGot` runs once a pack has arrived.
 */
export function packLine(doc: Document, el: Element, wanted: readonly Wanted[], canGet: boolean, onGot: () => void): HTMLElement {
  const line = h(doc, "div", { class: "selfp-map-packs", "data-testid": "map-packs", hidden: "" });
  if (!wanted.length) return line;
  void Promise.all(wanted.map(async (w) => ({ w, info: await packInfo(el, w.pack) }))).then((all) => {
    const parts: Node[] = [];
    for (const { w, info } of all) {
      if (info?.have) continue;
      const { text, many } = outlinesOf(w.names);
      if (!info || !canGet) {
        parts.push(h(doc, "div", { class: "selfp-map-pack" }, h(doc, "span", {}, `${text} ${many ? "are" : "is"} not included in this page.`)));
        continue;
      }
      const words = `${text} ${many ? "need" : "needs"} ${info.title || PACK_WORDS[w.pack]} (${sizeText(info.size)})`;
      const say = h(doc, "span", {}, words);
      const get = h(doc, "button", { type: "button", title: `Get ${info.title || PACK_WORDS[w.pack]} once, for every map` }, "Get") as HTMLButtonElement;
      get.addEventListener("click", (e) => {
        e.stopPropagation();
        get.disabled = true;
        get.textContent = "Getting…";
        void getPack(el, w.pack).then((r) => {
          if (r?.ok) {
            forgetShapes(w.pack);
            onGot();
            return;
          }
          get.disabled = false;
          get.textContent = "Get";
          say.textContent = r?.message ? `${words}. ${r.message}` : `${words}. It could not be got just now.`;
        });
      });
      // A row a pack: what needs it, and Get beside it.
      parts.push(h(doc, "div", { class: "selfp-map-pack" }, say, get));
    }
    line.replaceChildren(...parts);
    line.hidden = parts.length === 0;
  });
  return line;
}
