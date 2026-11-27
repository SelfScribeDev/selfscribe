/**
 * `spark` (v1.7): a sparkline inside a sentence. `~[3 5 2 8 6]~` draws a tiny line of those
 * numbers (spaces or commas between them); `~[bar: 3 5 2 8 6]~` draws bars. The lowest and
 * highest points get dots. Hovering, or focusing it and pressing the arrow keys, reads out one
 * value at a time. Without the plugin the numbers stay in the sentence as text.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, s, sourceOf } from "./dom.js";

export interface Spark {
  kind: "line" | "bar";
  values: number[];
}

/** The numbers of a sparkline and its kind; `bar:` (or `bars:`) in front makes bars. */
export function parseSpark(text: string): Spark {
  let t = text.trim();
  let kind: Spark["kind"] = "line";
  const m = /^(bars?|line)\s*:?\s+/i.exec(t);
  if (m) {
    kind = /^bar/i.test(m[1] ?? "") ? "bar" : "line";
    t = t.slice(m[0].length);
  }
  const values = t
    .split(/[\s,;]+/)
    .filter(Boolean)
    .map(Number)
    .filter((n) => Number.isFinite(n));
  return { kind, values };
}

const H = 16;
const PAD = 2.5;

/** A value as it was written, short: `1200`, `3.5`, `-2`. */
const fmt = (n: number) => String(Math.round(n * 100) / 100);

export function createSparkClient(): ClientPlugin {
  return {
    name: "spark",
    hydrate(element) {
      const src = sourceOf(element);
      const { kind, values } = parseSpark(src);
      if (values.length === 0) return;
      const doc = prepare(element, "spark");
      const n = values.length;
      const lo = Math.min(...values, kind === "bar" ? 0 : Infinity);
      const hi = Math.max(...values, kind === "bar" ? 0 : -Infinity);
      const span = hi - lo || 1;
      const step = kind === "bar" ? 6 : n > 24 ? 3 : 5;
      const w = Math.max(24, kind === "bar" ? n * step : (n - 1) * step + PAD * 2);
      const y = (v: number) => PAD + (H - PAD * 2) * (1 - (v - lo) / span);
      const x = (i: number) => (kind === "bar" ? i * step + step / 2 : n === 1 ? w / 2 : PAD + (i * (w - PAD * 2)) / (n - 1));
      const iMin = values.indexOf(Math.min(...values));
      const iMax = values.indexOf(Math.max(...values));
      const summary = `${values.map(fmt).join(", ")} (lowest ${fmt(values[iMin] ?? 0)}, highest ${fmt(values[iMax] ?? 0)})`;

      const svg = s(doc, "svg", { class: "selfp-spark-svg", viewBox: `0 0 ${w} ${H}`, width: w, height: H, "aria-hidden": "true", focusable: "false" });
      if (kind === "bar") {
        const base = y(0);
        values.forEach((v, i) => {
          const top = Math.min(y(v), base);
          svg.appendChild(s(doc, "rect", { class: `selfp-spark-bar${i === iMax ? " is-max" : i === iMin ? " is-min" : ""}`, "data-i": i, x: i * step + 0.75, y: top, width: step - 1.5, height: Math.max(1, Math.abs(y(v) - base)), rx: 1 }));
        });
      } else {
        const pts = values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`);
        if (n > 1) svg.appendChild(s(doc, "path", { class: "selfp-spark-area", d: `M${x(0).toFixed(1)},${H} L${pts.join(" L")} L${x(n - 1).toFixed(1)},${H} Z` }));
        svg.appendChild(s(doc, "polyline", { class: "selfp-spark-line", points: pts.join(" ") }));
        svg.appendChild(s(doc, "circle", { class: "selfp-spark-dot is-min", cx: x(iMin), cy: y(values[iMin] ?? 0), r: 1.9 }));
        svg.appendChild(s(doc, "circle", { class: "selfp-spark-dot is-max", cx: x(iMax), cy: y(values[iMax] ?? 0), r: 1.9 }));
      }
      const cursor = s(doc, "circle", { class: "selfp-spark-cursor", r: 2.6, cx: -10, cy: -10 });
      svg.appendChild(cursor);
      const tip = h(doc, "span", { class: "selfp-spark-tip", "aria-hidden": "true" });
      const live = h(doc, "span", { class: "selfp-sr-only", "aria-live": "polite" });

      const el = element as HTMLElement;
      el.setAttribute("contenteditable", "false");
      el.setAttribute("data-self-interactive", "");
      el.setAttribute("tabindex", "0");
      el.setAttribute("role", "img");
      el.setAttribute("aria-label", `${kind === "bar" ? "Bars" : "Sparkline"}: ${summary}`);
      el.setAttribute("title", summary);
      let at = -1;
      const show = (i: number, speak: boolean): void => {
        at = Math.max(0, Math.min(n - 1, i));
        const v = values[at] ?? 0;
        tip.textContent = `${fmt(v)} · ${at + 1} of ${n}`;
        tip.style.left = `${x(at)}px`;
        el.classList.add("is-reading");
        cursor.setAttribute("cx", String(x(at)));
        cursor.setAttribute("cy", String(kind === "bar" ? Math.min(y(v), y(0)) : y(v)));
        for (const b of Array.from(svg.querySelectorAll(".selfp-spark-bar"))) b.classList.toggle("is-at", b.getAttribute("data-i") === String(at));
        if (speak) live.textContent = `${fmt(v)}, ${at + 1} of ${n}`;
      };
      const hide = (): void => {
        at = -1;
        el.classList.remove("is-reading");
        for (const b of Array.from(svg.querySelectorAll(".selfp-spark-bar.is-at"))) b.classList.remove("is-at");
      };
      svg.addEventListener("pointermove", (e) => {
        const r = svg.getBoundingClientRect();
        if (r.width === 0) return;
        const px = (((e as PointerEvent).clientX - r.left) / r.width) * w;
        let best = 0;
        for (let i = 1; i < n; i++) if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i;
        show(best, false);
      });
      svg.addEventListener("pointerleave", () => {
        if (doc.activeElement !== el) hide();
      });
      el.addEventListener("focus", () => show(at < 0 ? n - 1 : at, false));
      el.addEventListener("blur", hide);
      el.addEventListener("keydown", (e) => {
        const k = (e as KeyboardEvent).key;
        if (k === "ArrowLeft" || k === "ArrowDown") show(at - 1, true);
        else if (k === "ArrowRight" || k === "ArrowUp") show(at + 1, true);
        else if (k === "Home") show(0, true);
        else if (k === "End") show(n - 1, true);
        else return;
        e.preventDefault();
      });
      el.replaceChildren(svg, tip, live);
    },
  };
}
