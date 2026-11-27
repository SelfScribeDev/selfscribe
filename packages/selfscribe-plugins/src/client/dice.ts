/**
 * `dice` and `pick` (v1.7): chance in a document. Inline, `[roll 2d6]` is a die button: click it
 * (or press Enter) and it rolls, shows the total with a short tumble, and each click rolls again.
 * The notation is the tabletop one: `d20`, `3d6+2`, `2d10-1`, `d%`, `4d6kh3` (keep the highest
 * three), `2d20kl1` (the lowest), and several terms added up (`1d8+1d6+3`); words after it are a
 * label (`[roll d20 initiative]`). A ```pick block lists options, one per line, and its "Pick one"
 * button shuffles through them and lands on one at random.
 *
 * Results are what the reader sees now: nothing is written back, so the text never changes by
 * chance. Randomness comes from `crypto.getRandomValues`; tests pass their own source. With
 * reduced motion the result shows at once.
 */

import type { ClientPlugin } from "selfscribe/client";
import { errorCard, h, prepare, s, sourceOf } from "./dom.js";

/** A whole number in `[0, n)`. */
export type RandomInt = (n: number) => number;

/** Uniform, from the platform's cryptographic source (rejection sampling, no modulo bias). */
export const cryptoRandom: RandomInt = (n) => {
  if (!(n > 1)) return 0;
  const buf = new Uint32Array(1);
  const limit = Math.floor(0x100000000 / n) * n;
  for (;;) {
    globalThis.crypto.getRandomValues(buf);
    const v = buf[0] as number;
    if (v < limit) return v % n;
  }
};

export interface DiceTerm {
  sign: 1 | -1;
  /** Dice: how many and how many sides; a plain number has `sides` 0 and `count` its value. */
  count: number;
  sides: number;
  keep?: { high: boolean; n: number };
}

export interface Dice {
  /** The notation as it reads, tidied (`2d6+3`). */
  notation: string;
  terms: DiceTerm[];
  label: string;
}

const TERM = /^([+-]?)(?:(\d{0,3})d(\d{1,4}|%)(?:k([hl])(\d{1,3}))?|(\d{1,6}))/i;

/** The dice of `2d6+3 label`, or null when it is not dice notation. */
export function parseDice(text: string): Dice | null {
  const t = text.trim().replace(/\s*([+-])\s*(?=\d|d)/gi, "$1");
  const m = /^(\S+)\s*(.*)$/.exec(t);
  if (!m) return null;
  let rest = m[1] ?? "";
  const terms: DiceTerm[] = [];
  let dice = 0;
  while (rest) {
    const x = TERM.exec(rest);
    if (!x || (terms.length > 0 && !x[1])) return null;
    const sign = x[1] === "-" ? -1 : 1;
    if (x[6] !== undefined) terms.push({ sign, count: Number(x[6]), sides: 0 });
    else {
      const count = x[2] ? Number(x[2]) : 1;
      const sides = x[3] === "%" ? 100 : Number(x[3]);
      if (count < 1 || count > 100 || sides < 2) return null;
      const term: DiceTerm = { sign, count, sides };
      if (x[4]) {
        const n = Number(x[5]);
        if (n < 1 || n > count) return null;
        term.keep = { high: x[4].toLowerCase() === "h", n };
      }
      terms.push(term);
      dice += count;
    }
    rest = rest.slice(x[0].length);
  }
  if (dice === 0 || dice > 200) return null;
  return { notation: (m[1] ?? "").replace(/^\+/, ""), terms, label: (m[2] ?? "").trim() };
}

export interface Roll {
  total: number;
  /** The dice of each term, and which of them count. */
  faces: { term: DiceTerm; rolls: number[]; kept: boolean[] }[];
}

/** Rolls `dice` with `random`. */
export function roll(dice: Dice, random: RandomInt = cryptoRandom): Roll {
  let total = 0;
  const faces: Roll["faces"] = [];
  for (const term of dice.terms) {
    if (term.sides === 0) {
      total += term.sign * term.count;
      faces.push({ term, rolls: [term.count], kept: [true] });
      continue;
    }
    const rolls = Array.from({ length: term.count }, () => 1 + random(term.sides));
    const kept = rolls.map(() => true);
    if (term.keep) {
      const order = rolls.map((v, i) => [v, i] as const).sort((a, b) => (term.keep?.high ? b[0] - a[0] : a[0] - b[0]) || a[1] - b[1]);
      kept.fill(false);
      for (const [, i] of order.slice(0, term.keep.n)) kept[i] = true;
    }
    total += term.sign * rolls.reduce((sum, v, i) => sum + (kept[i] ? v : 0), 0);
    faces.push({ term, rolls, kept });
  }
  return { total, faces };
}

/** How the roll came about: `2d6 (3, 4) + 3 = 10`; dice that do not count are in brackets. */
export function describeRoll(r: Roll): string {
  const parts = r.faces.map((f, i) => {
    const op = i === 0 ? (f.term.sign < 0 ? "-" : "") : f.term.sign < 0 ? " - " : " + ";
    if (f.term.sides === 0) return `${op}${f.term.count}`;
    const dice = `${f.term.count}d${f.term.sides}${f.term.keep ? `k${f.term.keep.high ? "h" : "l"}${f.term.keep.n}` : ""}`;
    return `${op}${dice} (${f.rolls.map((v, k) => (f.kept[k] ? String(v) : `[${v}]`)).join(", ")})`;
  });
  return `${parts.join("")} = ${r.total}`;
}

/** The lowest and highest totals, for the tumble's passing faces. */
export function range(dice: Dice): [number, number] {
  let lo = 0;
  let hi = 0;
  for (const t of dice.terms) {
    const n = t.keep ? t.keep.n : t.count;
    const [a, b] = t.sides === 0 ? [t.count, t.count] : [n, n * t.sides];
    if (t.sign > 0) {
      lo += a;
      hi += b;
    } else {
      lo -= b;
      hi -= a;
    }
  }
  return [lo, hi];
}

export interface ChanceOptions {
  /** The random source (tests pass a fixed sequence). */
  random?: RandomInt;
  /** Animate; by default, unless the reader asked for reduced motion. */
  motion?: boolean;
}

function wantsMotion(doc: Document, o: ChanceOptions): boolean {
  if (o.motion !== undefined) return o.motion;
  try {
    return !(doc.defaultView?.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? true);
  } catch {
    return false;
  }
}

/** A die face with pips, as a small icon. */
function die(doc: Document): SVGElement {
  const svg = s(doc, "svg", { class: "selfp-dice-icon", viewBox: "0 0 16 16", width: 14, height: 14, "aria-hidden": "true", focusable: "false" });
  svg.append(s(doc, "rect", { x: 1.5, y: 1.5, width: 13, height: 13, rx: 3, fill: "none", stroke: "currentColor", "stroke-width": 1.4 }));
  for (const [cx, cy] of [[5, 5], [8, 8], [11, 11]]) svg.append(s(doc, "circle", { cx, cy, r: 1.3, fill: "currentColor" }));
  return svg;
}

export function createDiceClient(options: ChanceOptions = {}): ClientPlugin {
  const random = options.random ?? cryptoRandom;
  return {
    name: "dice",
    hydrate(element) {
      const dice = parseDice(sourceOf(element));
      if (!dice) return;
      const doc = prepare(element, "dice");
      const el = element as HTMLElement;
      const what = `${dice.label ? `${dice.label}, ` : ""}${dice.notation}`;
      const value = h(doc, "span", { class: "selfp-dice-value" });
      const btn = h(doc, "button", { type: "button", class: "selfp-dice-btn", "aria-label": `Roll ${what}`, title: `Roll ${dice.notation}` }, die(doc), dice.label ? h(doc, "span", { class: "selfp-dice-label" }, dice.label) : null, h(doc, "span", { class: "selfp-dice-notation" }, dice.notation), value);
      const live = h(doc, "span", { class: "selfp-sr-only", "aria-live": "polite" });
      el.setAttribute("contenteditable", "false");
      el.setAttribute("data-self-interactive", "");
      el.replaceChildren(btn, live);
      let timer: ReturnType<typeof setInterval> | undefined;
      const [lo, hi] = range(dice);
      const show = (r: Roll): void => {
        el.classList.remove("is-rolling");
        el.setAttribute("data-rolled", "");
        value.textContent = String(r.total);
        const how = describeRoll(r);
        btn.title = `${how}. Click to roll again`;
        btn.setAttribute("aria-label", `${what}: ${r.total}. Roll again`);
        live.textContent = `${what}: ${r.total}. ${how}`;
      };
      btn.addEventListener("click", () => {
        clearInterval(timer);
        // The result is chosen now; the tumble only passes other faces on the way.
        const r = roll(dice, random);
        if (!wantsMotion(doc, options)) return show(r);
        el.classList.add("is-rolling");
        let n = 0;
        timer = setInterval(() => {
          if (++n >= 8 || !el.isConnected) {
            clearInterval(timer);
            show(r);
            return;
          }
          value.textContent = String(lo + Math.floor(Math.random() * (hi - lo + 1)));
        }, 55);
      });
      return () => clearInterval(timer);
    },
  };
}

// ------------------------------------------------------------------ pick

export interface Pick {
  title: string;
  options: string[];
}

/** The title and options of a pick block: `- option` lines, or every line when none has a bullet. */
export function parsePick(text: string): Pick {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("//"));
  const bullet = /^(?:[-*+]|\d+[.)])\s+(.*)$/;
  const hasBullets = lines.some((l) => bullet.test(l));
  const out: Pick = { title: "", options: [] };
  for (const l of lines) {
    const t = /^(?:#+\s*|title:\s*)(.*)$/i.exec(l);
    if (t) {
      out.title ||= (t[1] ?? "").trim();
      continue;
    }
    const b = bullet.exec(l);
    if (b) out.options.push((b[1] ?? "").trim());
    else if (!hasBullets) out.options.push(l);
    else out.title ||= l;
  }
  out.options = out.options.filter(Boolean);
  return out;
}

/** The highlights of a shuffle that ends on `end`: `steps` moves, never twice on one option. */
export function shufflePath(n: number, end: number, steps: number, random: (n: number) => number = (k) => Math.floor(Math.random() * k)): number[] {
  if (n < 2) return [end];
  const path: number[] = [end];
  for (let i = 1; i < steps; i++) {
    const next = path[0] as number;
    let v = random(n - 1);
    if (v >= next) v++;
    path.unshift(v);
  }
  return path;
}

export function createPickClient(options: ChanceOptions = {}): ClientPlugin {
  const random = options.random ?? cryptoRandom;
  return {
    name: "pick",
    hydrate(element) {
      const doc = prepare(element, "pick");
      const src = sourceOf(element);
      const pick = parsePick(src);
      element.setAttribute("contenteditable", "false");
      element.setAttribute("data-self-interactive", "");
      if (pick.options.length === 0) {
        element.replaceChildren(errorCard(doc, "Pick", "Write one option per line, starting with - .", src));
        return;
      }
      const root = h(doc, "figure", { class: "selfp-pick-root" });
      const id = `selfp-pick-${Math.random().toString(36).slice(2, 9)}`;
      if (pick.title) root.append(h(doc, "figcaption", { class: "selfp-pick-title", id }, pick.title));
      const list = h(doc, "ul", { class: "selfp-pick-list", "aria-labelledby": pick.title ? id : undefined }, ...pick.options.map((o, i) => h(doc, "li", { class: "selfp-pick-opt", "data-i": i }, o)));
      const btn = h(doc, "button", { type: "button", class: "selfp-pick-btn" }, "Pick one");
      const live = h(doc, "span", { class: "selfp-pick-read", role: "status", "aria-live": "polite" });
      root.append(list, h(doc, "div", { class: "selfp-pick-foot" }, btn, live));
      element.replaceChildren(root);
      const items = Array.from(list.children) as HTMLElement[];
      let timer: ReturnType<typeof setTimeout> | undefined;
      const light = (i: number, final: boolean): void => {
        items.forEach((li, k) => {
          li.classList.toggle("is-on", k === i && !final);
          li.classList.toggle("is-picked", k === i && final);
          if (k === i && final) li.setAttribute("aria-current", "true");
          else li.removeAttribute("aria-current");
        });
      };
      btn.addEventListener("click", () => {
        clearTimeout(timer);
        const end = random(pick.options.length);
        const done = (): void => {
          light(end, true);
          root.classList.remove("is-shuffling");
          btn.textContent = "Pick again";
          live.textContent = `Picked: ${pick.options[end] ?? ""}`;
        };
        if (!wantsMotion(doc, options) || pick.options.length < 2) return done();
        root.classList.add("is-shuffling");
        live.textContent = "";
        const path = shufflePath(pick.options.length, end, Math.min(14, 6 + pick.options.length));
        let k = 0;
        // Slows down towards the end, like a wheel.
        const step = (): void => {
          if (!element.isConnected) return;
          if (k >= path.length - 1) return done();
          light(path[k] as number, false);
          k++;
          timer = setTimeout(step, 45 + k * k * 2.2);
        };
        step();
      });
      return () => clearTimeout(timer);
    },
  };
}
