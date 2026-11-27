/**
 * A signature as the cell of a `signature` column (D258): the sketch block's own pen lines
 * (D248) joined in one line with `; `, ending in the date it was signed, so it reads as a
 * signature in the text and fits in one CSV cell:
 *
 *   pen 3: 12,96 40,60 61,92 88,57; pen 3: 120,80 190,78; signed 2026-11-21 14:05
 *
 * Places are whole numbers in the sketch's signature box (`SIGN_SIZE`, 420 by 150). Strokes are
 * simplified, more and more, until the cell is at most `SIGN_MAX` characters; past that it is
 * refused in plain words. The engine (`data/sign.rs`), the form pages' own pad and the hosted
 * form's handler keep to the same shape. Here too: the small drawing a table or card shows, and
 * the pad a form signs on, drawn as the sketch block draws its signature line.
 */

import { h, s } from "./dom.js";
import { stamp } from "./sketch-editor.js";
import { itemLine, parseSketch, SIGN_SIZE, simplify, type Pt } from "./sketch-parse.js";
import { penPath, signedOn } from "./sketch.js";

/** The most characters a signature cell holds: a form's cell limit (D215). */
export const SIGN_MAX = 2000;
export const SIGN_W = SIGN_SIZE.w;
export const SIGN_H = SIGN_SIZE.h;
/** How far a stroke may be simplified, step by step, to fit. */
export const SIGN_EPS = [1.2, 2, 3, 4.5, 6] as const;
/** The width a signature's pen draws at, as the sketch block's signature mode does. */
export const SIGN_PEN = 3;

export const TOO_BIG = "That signature has too much detail to keep. Clear it and sign again, a little more simply.";

const PT = "\\d{1,3},\\d{1,3}";
const PEN = `pen 3: ${PT}(?: ${PT})*`;
/** The whole shape of a signature cell. */
export const SIGN_SHAPE = new RegExp(`^${PEN}(?:; ${PEN})*; signed \\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}$`);

const clamp = (p: Pt): Pt => ({ x: Math.min(SIGN_W, Math.max(0, p.x)), y: Math.min(SIGN_H, Math.max(0, p.y)) });

/** The cell of a signature drawn as `strokes`, signed `when` (`2026-11-21 14:05`; now when left out). */
export function signatureCell(strokes: readonly (readonly Pt[])[], when: string = stamp()): { ok: true; text: string } | { ok: false; why: string } {
  const drawn = strokes.filter((st) => st.length > 0).map((st) => st.map(clamp));
  if (!drawn.length) return { ok: false, why: "Sign first." };
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(when)) return { ok: false, why: "The date of a signature is written 2026-11-21 14:05." };
  for (const eps of SIGN_EPS) {
    const text = `${drawn.map((st) => itemLine({ kind: "pen", pts: simplify(st, eps), tone: "ink", width: SIGN_PEN })).join("; ")}; signed ${when}`;
    if (text.length <= SIGN_MAX) return { ok: true, text };
  }
  return { ok: false, why: TOO_BIG };
}

/** The strokes and date of a signature cell, or null for anything else. */
export function readSignature(cell: string): { strokes: Pt[][]; signed: string } | null {
  const text = cell.trim();
  if (text.length > SIGN_MAX || !SIGN_SHAPE.test(text)) return null;
  const parts = text.split("; ");
  const signed = (parts.pop() ?? "").replace(/^signed /, "");
  const { sketch, errors } = parseSketch(parts.join("\n"));
  if (errors.length) return null;
  const strokes: Pt[][] = [];
  for (const it of sketch.items) {
    if (it.kind !== "pen") return null;
    if (it.pts.some((p) => p.x > SIGN_W || p.y > SIGN_H)) return null;
    strokes.push(it.pts);
  }
  return { strokes, signed };
}

/** Whether a cell is a signature, in shape and size. */
export function isSignatureCell(cell: string): boolean {
  return readSignature(cell) !== null;
}

/** A signature cell drawn small with the day it was signed, as SVG text. Null for anything else. */
export function signatureSvg(cell: string, height = 48): string | null {
  const sig = readSignature(cell);
  if (!sig) return null;
  const on = signedOn(sig.signed);
  const paths = sig.strokes.map((st) => `<path d="${penPath(st)}"/>`).join("");
  return `<figure class="self-sig"><svg viewBox="0 0 ${SIGN_W} ${SIGN_H}" height="${height}" role="img" aria-label="Signed ${on}"><g fill="none" stroke="currentColor" stroke-width="${SIGN_PEN}" stroke-linecap="round" stroke-linejoin="round">${paths}</g></svg><figcaption>${on}</figcaption></figure>`;
}

/** A signature cell drawn small with its date, as the engine draws it in a table (`sign.rs`). */
export function signatureFigure(doc: Document, cell: string): HTMLElement | null {
  const sig = readSignature(cell);
  if (!sig) return null;
  const on = signedOn(sig.signed);
  const ink = s(doc, "g", { fill: "none", stroke: "currentColor", "stroke-width": SIGN_PEN, "stroke-linecap": "round", "stroke-linejoin": "round" }, ...sig.strokes.map((st) => s(doc, "path", { d: penPath(st) })));
  const svg = s(doc, "svg", { class: "self-sig-svg", viewBox: `0 0 ${SIGN_W} ${SIGN_H}`, width: 112, height: 40, role: "img", "aria-label": `Signed ${on}` }, ink);
  return h(doc, "figure", { class: "self-sig" }, svg, h(doc, "figcaption", {}, on));
}

/** What a pad tells its owner: the new cell (empty after Clear), or why it could not keep it. */
export type PadChange = { value: string } | { why: string };

/**
 * A pad to sign on with a finger, a pen or the mouse, filled with `value`: the sketch block's
 * signature line (a rule with a cross, "Sign here", the date under the line once signed) and
 * Clear under it. `change` hears each finished stroke and each Clear.
 */
export function signPad(doc: Document, value: string, label: string, change: (c: PadChange) => void): HTMLElement {
  const old = readSignature(value);
  let strokes: Pt[][] = old ? old.strokes.map((st) => st.map((p) => ({ ...p }))) : [];
  let when = old?.signed ?? "";
  let cur: Pt[] | null = null;
  const y = SIGN_H - 34;
  const ink = s(doc, "g", { class: "v-sig-ink", fill: "none", "stroke-width": SIGN_PEN, "stroke-linecap": "round", "stroke-linejoin": "round" });
  const under = s(doc, "text", { x: 24, y: SIGN_H - 12, class: "v-sig-under", "font-size": 12 });
  const svg = s(
    doc,
    "svg",
    { class: "v-sig-svg", viewBox: `0 0 ${SIGN_W} ${SIGN_H}`, role: "img", tabindex: 0, "aria-label": `${label}: sign here with a finger, a pen or the mouse` },
    s(doc, "path", { d: `M24 ${y}H${SIGN_W - 24}`, class: "v-sig-rule" }),
    s(doc, "path", { d: `M30 ${y - 22}l12 12m0 -12l-12 12`, class: "v-sig-rule is-cross" }),
    under,
    ink,
  ) as SVGSVGElement;
  const hint = h(doc, "span", { class: "v-sig-hint", "aria-hidden": "true" }, "Sign here");
  const said = h(doc, "span", { class: "v-sig-said", role: "status" });
  const clear = h(doc, "button", { type: "button", class: "v-sig-clear", title: "Take the signature away" }, "Clear") as HTMLButtonElement;
  const paint = (): void => {
    ink.replaceChildren(...strokes.map((st) => s(doc, "path", { d: penPath(st) })));
    under.textContent = strokes.length && when ? `Signed ${signedOn(when)}` : "";
    hint.hidden = strokes.length > 0;
    clear.hidden = strokes.length === 0;
  };
  const at = (e: PointerEvent): Pt => {
    const r = svg.getBoundingClientRect();
    return { x: ((e.clientX - r.left) * SIGN_W) / (r.width || SIGN_W), y: ((e.clientY - r.top) * SIGN_H) / (r.height || SIGN_H) };
  };
  svg.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    try {
      svg.setPointerCapture?.(e.pointerId);
    } catch {
      // A pointer the browser does not know (a synthetic one): drawing works without capture.
    }
    if (!when) when = stamp();
    cur = [at(e)];
    strokes.push(cur);
    said.textContent = "";
    paint();
  });
  svg.addEventListener("pointermove", (e) => {
    if (!cur) return;
    cur.push(at(e));
    paint();
  });
  const end = (): void => {
    if (!cur) return;
    cur = null;
    const made = signatureCell(strokes, when);
    if (made.ok) change({ value: made.text });
    else {
      strokes.pop();
      paint();
      said.textContent = made.why;
      change({ why: made.why });
    }
  };
  svg.addEventListener("pointerup", end);
  svg.addEventListener("pointercancel", end);
  clear.addEventListener("click", () => {
    strokes = [];
    when = "";
    said.textContent = "";
    paint();
    change({ value: "" });
  });
  paint();
  return h(doc, "div", { class: "v-sig" }, h(doc, "div", { class: "v-sig-paper" }, svg, hint), h(doc, "div", { class: "v-sig-bar" }, said, clear));
}
