/**
 * `chess`: a board for a FEN position or a PGN game (D92), drawn as SVG with the pieces as
 * text glyphs (no images), the move list, and buttons and arrow keys to step through the game.
 * The last move is highlighted; a move that is not legal stops the replay with a note.
 * `[Orientation "black"]` (or `flip: yes` on the first line) shows the board from Black's side.
 */

import type { ClientPlugin } from "selfscribe/client";
import type { PluginSettings } from "../types.js";
import { errorCard, h, prepare, s, sourceOf } from "./dom.js";
import { parseGame, sqName, type Game, type Position } from "./chess-rules.js";

const GLYPH: Record<string, string> = { k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" };
const NAMES: Record<string, string> = { k: "king", q: "queen", r: "rook", b: "bishop", n: "knight", p: "pawn" };
/** The text (not emoji) presentation of the glyphs. */
const TEXT_STYLE = String.fromCharCode(0xfe0e);
const SQ = 44;
const PAD = 16;
let boards = 0;

function drawBoard(doc: Document, pos: Position, flipped: boolean, last: { from: number; to: number } | null, coords: boolean): SVGElement {
  const size = SQ * 8 + (coords ? PAD : 0);
  const off = coords ? PAD : 0;
  const svg = s(doc, "svg", { class: "selfp-chess-board", viewBox: `0 0 ${size} ${size}`, role: "img", "aria-label": describe(pos) });
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const sq = r * 8 + f;
      const x = off + (flipped ? 7 - f : f) * SQ;
      const y = (flipped ? r : 7 - r) * SQ;
      const light = (r + f) % 2 === 1;
      const hot = last !== null && (sq === last.from || sq === last.to);
      svg.appendChild(s(doc, "rect", { x, y, width: SQ, height: SQ, class: `selfp-chess-sq ${light ? "selfp-chess-light" : "selfp-chess-dark"}${hot ? " selfp-chess-last" : ""}` }));
      const p = pos.board[sq] ?? ".";
      if (p !== ".") {
        const white = p === p.toUpperCase();
        svg.appendChild(
          s(doc, "text", { x: x + SQ / 2, y: y + SQ / 2 + 1, class: `selfp-chess-piece ${white ? "selfp-chess-w" : "selfp-chess-b"}`, "text-anchor": "middle", "dominant-baseline": "central" }, `${GLYPH[p.toLowerCase()] ?? ""}${TEXT_STYLE}`),
        );
      }
    }
  }
  if (coords) {
    for (let i = 0; i < 8; i++) {
      const file = "abcdefgh"[flipped ? 7 - i : i] ?? "";
      const rank = String(flipped ? i + 1 : 8 - i);
      svg.appendChild(s(doc, "text", { x: off + i * SQ + SQ / 2, y: SQ * 8 + PAD / 2 + 1, class: "selfp-chess-coord", "text-anchor": "middle", "dominant-baseline": "central" }, file));
      svg.appendChild(s(doc, "text", { x: PAD / 2, y: i * SQ + SQ / 2, class: "selfp-chess-coord", "text-anchor": "middle", "dominant-baseline": "central" }, rank));
    }
  }
  return svg;
}

/** A spoken summary of a position (for the board's label). */
function describe(pos: Position): string {
  const side = (white: boolean) =>
    pos.board
      .map((p, sq) => (p !== "." && (p === p.toUpperCase()) === white ? `${NAMES[p.toLowerCase()] ?? p} ${sqName(sq)}` : ""))
      .filter(Boolean)
      .join(", ");
  return `Chess position, ${pos.turn === "w" ? "White" : "Black"} to move. White: ${side(true)}. Black: ${side(false)}.`;
}

function title(g: Game): string {
  const w = g.headers["White"];
  const b = g.headers["Black"];
  return w || b ? `${w ?? "?"} – ${b ?? "?"}` : "";
}

export function createChessClient(settings: PluginSettings = {}): ClientPlugin {
  return {
    name: "chess",
    hydrate(element) {
      const doc = prepare(element, "chess");
      const src = sourceOf(element);
      let text = src;
      let flip = false;
      const first = /^\s*flip:\s*(yes|true|on|black)\s*\n/i.exec(text);
      if (first) {
        flip = true;
        text = text.slice(first[0].length);
      }
      const game = parseGame(text);
      if (!game) {
        element.replaceChildren(errorCard(doc, "Chess", "Write a FEN position (one line) or a game in PGN (moves like 1. e4 e5 2. Nf3).", src));
        return;
      }
      flip = flip || /^black$/i.test(game.headers["Orientation"] ?? "");
      const coords = settings["coordinates"] !== false;
      const theme = typeof settings["board"] === "string" ? settings["board"] : "theme";
      let ply = game.moves.length === 0 ? 0 : game.moves.length;
      const id = `selfp-chess-${++boards}`;
      const root = h(doc, "figure", { class: `selfp-chess-figure selfp-chess-${theme}`, tabindex: "0", "aria-roledescription": "chess board", "data-self-interactive": "", contenteditable: "false" });
      const boardBox = h(doc, "div", { class: "selfp-chess-boardbox" });
      const side = h(doc, "div", { class: "selfp-chess-side" });
      const head = title(game);
      if (head) side.appendChild(h(doc, "div", { class: "selfp-chess-title" }, head));
      const meta = [game.headers["Event"], game.headers["Site"], game.headers["Date"]?.replace(/\.\?\?/g, "")].filter((x) => x && x !== "?").join(" · ");
      if (meta) side.appendChild(h(doc, "div", { class: "selfp-chess-meta" }, meta));
      const status = h(doc, "div", { class: "selfp-chess-status", "aria-live": "polite", id: `${id}-status` });
      const list = h(doc, "ol", { class: "selfp-chess-moves" });
      const buttons: HTMLButtonElement[] = [];
      let interacted = false;
      const go = (n: number) => {
        interacted = true;
        ply = Math.max(0, Math.min(game.moves.length, n));
        render();
      };
      const btn = (label: string, glyph: string, fn: () => void) => {
        const b = h(doc, "button", { type: "button", class: "selfp-chess-btn", "aria-label": label, title: label }, glyph) as HTMLButtonElement;
        b.addEventListener("click", (e) => {
          e.preventDefault();
          fn();
        });
        buttons.push(b);
        return b;
      };
      const controls = h(
        doc,
        "div",
        { class: "selfp-chess-controls" },
        btn("First position", "⏮", () => go(0)),
        btn("Previous move", "◀", () => go(ply - 1)),
        btn("Next move", "▶", () => go(ply + 1)),
        btn("Last move", "⏭", () => go(game.moves.length)),
        btn("Flip the board", "⇅", () => {
          flip = !flip;
          render();
        }),
      );
      const moveEls: HTMLElement[] = [];
      for (let i = 0; i < game.moves.length; i += 2) {
        const li = h(doc, "li", { class: "selfp-chess-pair", value: String(Math.floor(i / 2) + (game.start.full || 1)) });
        for (const k of [i, i + 1]) {
          const m = game.moves[k];
          if (!m) continue;
          const b = h(doc, "button", { type: "button", class: "selfp-chess-move" }, m.san);
          b.addEventListener("click", (e) => {
            e.preventDefault();
            go(k + 1);
          });
          moveEls[k] = b;
          li.appendChild(b);
          const c = game.comments.get(k);
          if (c) li.appendChild(h(doc, "span", { class: "selfp-chess-comment" }, c));
        }
        list.appendChild(li);
      }
      side.append(controls, status);
      if (game.moves.length > 0) side.appendChild(list);
      if (game.illegal) side.appendChild(h(doc, "p", { class: "selfp-chess-note", role: "note" }, `Stopped at ${game.illegal.san}: not a legal move here.`));
      if (game.result) side.appendChild(h(doc, "div", { class: "selfp-chess-result" }, game.result));
      root.append(boardBox, side);
      const render = () => {
        const pos = game.positions[ply] ?? game.start;
        const m = ply > 0 ? game.moves[ply - 1] : undefined;
        boardBox.replaceChildren(drawBoard(doc, pos, flip, m ? { from: m.from, to: m.to } : null, coords));
        moveEls.forEach((el, i) => el?.setAttribute("aria-current", String(i === ply - 1)));
        const n = Math.floor((ply - 1) / 2) + game.start.full;
        status.textContent = ply === 0 ? (game.moves.length ? "Start position" : `${pos.turn === "w" ? "White" : "Black"} to move`) : `${n}${(ply - 1) % 2 === 0 ? "." : "…"} ${m?.san ?? ""}`;
        buttons[0]!.disabled = buttons[1]!.disabled = ply === 0;
        buttons[2]!.disabled = buttons[3]!.disabled = ply === game.moves.length;
        const cur = moveEls[ply - 1];
        if (interacted && cur && list.scrollHeight > list.clientHeight) {
          const top = cur.offsetTop - list.offsetTop;
          if (top < list.scrollTop || top > list.scrollTop + list.clientHeight - 24) list.scrollTop = Math.max(0, top - list.clientHeight / 2);
        }
      };
      root.addEventListener("keydown", (e) => {
        const k = e.key;
        if (k === "ArrowRight" || k === "ArrowLeft" || k === "Home" || k === "End") {
          e.preventDefault();
          go(k === "ArrowRight" ? ply + 1 : k === "ArrowLeft" ? ply - 1 : k === "Home" ? 0 : game.moves.length);
        }
      });
      if (game.moves.length === 0) {
        controls.hidden = true;
      }
      render();
      element.replaceChildren(root);
    },
  };
}
