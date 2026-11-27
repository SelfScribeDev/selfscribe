/**
 * `qr`: a QR code for the line's text, drawn as one SVG path (qrcode-generator computes the
 * modules; an optional peer loaded on the first marked element). Dark modules on a light
 * tile in every theme, because not every scanner reads inverted codes. The text is shown
 * under the code; an https link stays an ordinary link.
 */

import { lazyPeer, type ClientPlugin } from "selfscribe/client";
import { errorCard, h, prepare, s, sourceOf } from "./dom.js";

interface QrCode {
  addData(data: string, mode?: string): void;
  make(): void;
  getModuleCount(): number;
  isDark(row: number, col: number): boolean;
}
type QrFactory = (type: number, level: "L" | "M" | "Q" | "H") => QrCode;
type Load = () => Promise<unknown>;

const isFactory = (m: unknown): m is QrFactory => typeof m === "function";
const defaultLoad: Load = () => import("qrcode-generator");

/** UTF-8 bytes as a byte string (the library maps each char code to one byte). */
function utf8(text: string): string {
  let out = "";
  for (const b of new TextEncoder().encode(text)) out += String.fromCharCode(b);
  return out;
}

export function qrPath(qr: QrCode, quiet: number): { d: string; size: number } {
  const n = qr.getModuleCount();
  let d = "";
  for (let r = 0; r < n; r++) {
    let c = 0;
    while (c < n) {
      if (!qr.isDark(r, c)) {
        c++;
        continue;
      }
      const start = c;
      while (c < n && qr.isDark(r, c)) c++;
      d += `M${start + quiet},${r + quiet}h${c - start}v1h${start - c}z`;
    }
  }
  return { d, size: n + quiet * 2 };
}

export function renderQr(factory: QrFactory, doc: Document, text: string, level: "L" | "M" | "Q" | "H", size: number): HTMLElement {
  const qr = factory(0, level);
  qr.addData(utf8(text), "Byte");
  qr.make();
  const { d, size: units } = qrPath(qr, 2);
  const svg = s(
    doc,
    "svg",
    { class: "selfp-qr-svg", viewBox: `0 0 ${units} ${units}`, role: "img", "aria-label": `QR code: ${text}`, "shape-rendering": "crispEdges" },
    s(doc, "rect", { class: "selfp-qr-bg", width: units, height: units }),
    s(doc, "path", { class: "selfp-qr-fg", d }),
  );
  svg.style.width = `${size}px`;
  const isLink = /^https:\/\/[^\s]+$/i.test(text);
  const caption = h(doc, "figcaption", { class: "selfp-qr-caption" });
  if (isLink) caption.appendChild(h(doc, "a", { href: text, rel: "noopener noreferrer" }, text.replace(/^https:\/\//i, "")));
  else caption.appendChild(h(doc, "span", undefined, text));
  return h(doc, "figure", { class: "selfp-figure selfp-qr-figure" }, h(doc, "div", { class: "selfp-qr-tile" }, svg), caption);
}

export function createQrClient(settings: { level?: unknown; size?: unknown }, load: Load = defaultLoad): ClientPlugin {
  const peer = lazyPeer("qrcode-generator", load, isFactory);
  const level = typeof settings.level === "string" && /^[LMQH]$/.test(settings.level) ? (settings.level as "L" | "M" | "Q" | "H") : "M";
  const size = Math.max(80, Math.min(480, Number(settings.size) || 168));
  return {
    name: "qr",
    async hydrate(element) {
      const doc = prepare(element, "qr");
      const text = sourceOf(element).trim();
      if (text === "") {
        element.replaceChildren(errorCard(doc, "QR code", "Write the text or link after “qr:”."));
        return;
      }
      const factory = await peer();
      try {
        element.replaceChildren(renderQr(factory, doc, text, level, size));
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        element.replaceChildren(
          errorCard(doc, "QR code", /overflow/i.test(msg) ? "This text is too long for a QR code (about 2 900 bytes at most)." : msg, text),
        );
      }
    },
  };
}
