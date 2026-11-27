/**
 * `cards` (v1.5 X16): playing cards from text. Hands, a board and notes drawn as real-looking
 * cards (text and CSS, no images), with poker hands named and the winner marked, a board you
 * step through street by street (pre-flop, flop, turn, river), and blackjack totals. The
 * notation is in `cards-rules.ts`.
 */

import type { ClientPlugin } from "selfscribe/client";
import type { PluginSettings } from "../types.js";
import { errorCard, h, prepare, sourceOf } from "./dom.js";
import { bestHand, blackjack, cardName, compareScores, earlyName, parseTable, score5, type Card, type Score, type Table } from "./cards-rules.js";

const SYMBOL: Record<string, string> = { s: "♠", h: "♥", d: "♦", c: "♣" };
const RANK: Record<number, string> = { 14: "A", 13: "K", 12: "Q", 11: "J", 10: "10" };
/** The text (not emoji) presentation of the suit glyphs. */
const TEXT_STYLE = String.fromCharCode(0xfe0e);
const STREET = ["Pre-flop", "Flop", "Turn", "River"];

function cardEl(doc: Document, c: Card, extra = ""): HTMLElement {
  if (c.rank === 0) return h(doc, "span", { class: `selfp-card selfp-card-back${extra}`, role: "img", "aria-label": cardName(c) });
  const rank = RANK[c.rank] ?? String(c.rank);
  const suit = `${SYMBOL[c.suit ?? "s"] ?? ""}${TEXT_STYLE}`;
  return h(
    doc,
    "span",
    { class: `selfp-card selfp-card-${c.suit}${extra}`, role: "img", "aria-label": cardName(c) },
    h(doc, "span", { class: "selfp-card-corner", "aria-hidden": "true" }, h(doc, "b", {}, rank), h(doc, "i", {}, suit)),
    h(doc, "span", { class: "selfp-card-pip", "aria-hidden": "true" }, c.rank >= 11 && c.rank <= 13 ? rank : suit),
    h(doc, "span", { class: "selfp-card-corner selfp-card-corner-b", "aria-hidden": "true" }, h(doc, "b", {}, rank), h(doc, "i", {}, suit)),
  );
}

function row(doc: Document, cards: Card[], best: Card[] | null, cls = "selfp-cards-row"): HTMLElement {
  const el = h(doc, "div", { class: cls });
  for (const c of cards) el.appendChild(cardEl(doc, c, best && best.includes(c) ? " selfp-card-best" : best ? " selfp-card-dim" : ""));
  return el;
}

interface Scored {
  score: Score | null;
  label: string;
  state: "" | "win" | "lose" | "bust" | "tie";
}

/** What each hand has at street `step` of a hold'em board (all streets for other games). */
function scoreHands(t: Table, step: number): Scored[] {
  const board = t.streets.slice(0, step).flat();
  if (t.game === "blackjack") {
    const totals = t.hands.map((hd) => blackjack(hd.cards));
    const dealerAt = t.hands.findIndex((hd) => /^dealer$/i.test(hd.name));
    const dealer = dealerAt >= 0 ? totals[dealerAt] : null;
    return totals.map((b, i) => {
      const label = b.natural ? "Blackjack" : b.bust ? `${b.total}, bust` : `${b.total}${b.soft ? " (soft)" : ""}`;
      let state: Scored["state"] = b.bust ? "bust" : "";
      const hidden = t.hands[dealerAt]?.cards.some((c) => c.rank === 0) ?? true;
      if (dealer && i !== dealerAt && !b.bust && !hidden) state = dealer.bust || b.total > dealer.total ? "win" : b.total === dealer.total ? "tie" : "lose";
      return { score: null, label, state };
    });
  }
  if (t.game === "none") return t.hands.map(() => ({ score: null, label: "", state: "" }));
  const scores = t.hands.map((hd) => (hd.cards.length === 0 ? null : t.game === "poker" && hd.cards.length === 5 && hd.cards.every((c) => c.rank > 0) ? score5(hd.cards) : bestHand([...hd.cards, ...board])));
  const final = t.game === "poker" || step >= t.streets.length;
  const live = scores.filter((s): s is Score => s !== null);
  const top = live.reduce<Score | null>((m, s) => (!m || compareScores(s, m) > 0 ? s : m), null);
  const winners = top ? live.filter((s) => compareScores(s, top) === 0).length : 0;
  return scores.map((s, i) => {
    const hd = t.hands[i];
    const label = s ? s.name : hd ? earlyName([...hd.cards, ...board]) : "";
    const state: Scored["state"] = !final || !s || !top || t.hands.length < 2 ? "" : compareScores(s, top) === 0 ? (winners > 1 ? "tie" : "win") : "lose";
    return { score: s, label, state };
  });
}

export function createCardsClient(settings: PluginSettings = {}): ClientPlugin {
  return {
    name: "cards",
    hydrate(element) {
      const doc = prepare(element, "cards");
      const src = sourceOf(element);
      const t = parseTable(src);
      if (t.hands.length === 0 && t.streets.length === 0) {
        element.replaceChildren(errorCard(doc, "Playing cards", "Write cards like `As Kd 10h 7c ??`, a `board:` line and `hand NAME:` lines. `game: blackjack` counts totals.", src));
        return;
      }
      const felt = settings["table"] !== "theme";
      const four = settings["colours"] === "four";
      const root = h(doc, "figure", {
        class: `selfp-cards-table${felt ? " selfp-cards-felt" : ""}${four ? " selfp-cards-four" : ""}`,
        tabindex: "0",
        "aria-roledescription": "card table",
        "data-self-interactive": "",
        contenteditable: "false",
      });
      let step = t.streets.length;
      const head = h(doc, "div", { class: "selfp-cards-head" });
      const boardBox = h(doc, "div", { class: "selfp-cards-board" });
      const handsBox = h(doc, "div", { class: "selfp-cards-hands" });
      const controls = h(doc, "div", { class: "selfp-cards-steps", role: "group", "aria-label": "Streets" });
      const status = h(doc, "span", { class: "selfp-cards-street", "aria-live": "polite" });
      const btn = (label: string, glyph: string, fn: () => void): HTMLButtonElement => {
        const b = h(doc, "button", { type: "button", class: "selfp-cards-btn", "aria-label": label, title: label }, glyph) as HTMLButtonElement;
        b.addEventListener("click", (e) => {
          e.preventDefault();
          fn();
        });
        return b;
      };
      const prev = btn("Previous street", "◀", () => go(step - 1));
      const next = btn("Next street", "▶", () => go(step + 1));
      controls.append(prev, status, next);
      if (t.title) head.appendChild(h(doc, "span", { class: "selfp-cards-title" }, t.title));
      if (t.pot) head.appendChild(h(doc, "span", { class: "selfp-cards-pot" }, `Pot ${t.pot}`));
      if (t.game === "holdem" && t.streets.length > 0) head.appendChild(controls);
      root.append(head);
      if (t.streets.length > 0) root.append(boardBox);
      root.append(handsBox);
      if (t.notes.length > 0) {
        const notes = h(doc, "ul", { class: "selfp-cards-notes" });
        for (const n of t.notes) notes.appendChild(h(doc, "li", {}, n));
        root.append(notes);
      }
      if (t.bad.length > 0) root.append(h(doc, "p", { class: "selfp-cards-bad", role: "note" }, `Not cards: ${t.bad.join(", ")}. A card is a rank (A K Q J 10 9 … 2) and a suit (s h d c).`));
      const render = (): void => {
        const scored = scoreHands(t, step);
        // The board: the streets shown so far, the rest face down.
        boardBox.replaceChildren();
        const winner = scored.find((x) => x.state === "win")?.score?.best ?? null;
        t.streets.forEach((street, i) => {
          const shown = i < step;
          const cards = shown ? street : street.map((): Card => ({ rank: 0, suit: null, text: "??" }));
          boardBox.appendChild(row(doc, cards, shown && winner ? winner.filter((c) => street.includes(c)) : null, `selfp-cards-row selfp-cards-street-${i}${shown ? "" : " selfp-cards-hidden"}`));
        });
        handsBox.replaceChildren();
        t.hands.forEach((hd, i) => {
          const s = scored[i];
          const best = s?.state === "win" || s?.state === "tie" ? (s.score?.best ?? null) : null;
          const box = h(doc, "div", { class: `selfp-cards-hand${s?.state ? ` is-${s.state}` : ""}` });
          if (hd.name) box.appendChild(h(doc, "span", { class: "selfp-cards-name" }, hd.name));
          box.appendChild(row(doc, hd.cards, best ? best.filter((c) => hd.cards.includes(c)) : null, "selfp-cards-row selfp-cards-fan"));
          const meta = h(doc, "span", { class: "selfp-cards-meta" });
          if (s?.label) meta.appendChild(h(doc, "span", { class: "selfp-cards-score" }, s.label));
          if (s?.state === "win") meta.appendChild(h(doc, "span", { class: "selfp-cards-badge" }, t.game === "blackjack" ? "Wins" : "Winner"));
          if (s?.state === "tie") meta.appendChild(h(doc, "span", { class: "selfp-cards-badge" }, t.game === "blackjack" ? "Push" : "Split"));
          if (hd.note) meta.appendChild(h(doc, "span", { class: "selfp-cards-note" }, hd.note));
          box.appendChild(meta);
          handsBox.appendChild(box);
        });
        status.textContent = STREET[Math.min(step, 3)] ?? `Street ${step}`;
        prev.disabled = step === 0;
        next.disabled = step >= t.streets.length;
      };
      const go = (n: number): void => {
        step = Math.max(0, Math.min(t.streets.length, n));
        render();
      };
      root.addEventListener("keydown", (e) => {
        if (t.game !== "holdem" || t.streets.length === 0) return;
        if (e.key === "ArrowRight" || e.key === "ArrowLeft" || e.key === "Home" || e.key === "End") {
          e.preventDefault();
          go(e.key === "ArrowRight" ? step + 1 : e.key === "ArrowLeft" ? step - 1 : e.key === "Home" ? 0 : t.streets.length);
        }
      });
      render();
      element.replaceChildren(root);
    },
  };
}
