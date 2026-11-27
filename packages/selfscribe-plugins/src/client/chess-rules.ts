/**
 * Chess for the `chess` plugin (D92): FEN positions, PGN games and the moves between them.
 * Enough rules to replay standard algebraic notation: pieces, pawns (double steps, en passant,
 * promotion), castling, check. No engine, no clocks.
 */

export type Color = "w" | "b";

export interface Position {
  /** 64 squares, a1 = 0, h1 = 7, a8 = 56; `.` empty, `PNBRQK` white, `pnbrqk` black. */
  board: string[];
  turn: Color;
  /** Castling rights, a subset of `KQkq`. */
  castling: string;
  /** En passant target square, or -1. */
  ep: number;
  half: number;
  full: number;
}

export interface Move {
  from: number;
  to: number;
  piece: string;
  capture: string;
  promotion: string;
  castle: "" | "K" | "Q";
  ep: boolean;
  san: string;
}

export const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

export const sqName = (sq: number): string => `${"abcdefgh"[sq % 8]}${Math.floor(sq / 8) + 1}`;
export const sqOf = (name: string): number => (name.charCodeAt(0) - 97) + (name.charCodeAt(1) - 49) * 8;

const colorOf = (p: string): Color | null => (p === "." ? null : p === p.toUpperCase() ? "w" : "b");

/** Reads a FEN; `null` when it is not one. */
export function parseFen(fen: string): Position | null {
  const f = fen.trim().split(/\s+/);
  const rows = (f[0] ?? "").split("/");
  if (rows.length !== 8) return null;
  const board = new Array<string>(64).fill(".");
  for (let r = 0; r < 8; r++) {
    let file = 0;
    for (const ch of rows[r] ?? "") {
      if (/[1-8]/.test(ch)) file += Number(ch);
      else if (/[pnbrqkPNBRQK]/.test(ch)) {
        if (file > 7) return null;
        board[(7 - r) * 8 + file] = ch;
        file++;
      } else return null;
    }
    if (file !== 8) return null;
  }
  const turn = f[1] === "b" ? "b" : "w";
  const castling = f[2] && f[2] !== "-" ? f[2].replace(/[^KQkq]/g, "") : "";
  const ep = f[3] && /^[a-h][36]$/.test(f[3]) ? sqOf(f[3]) : -1;
  return { board, turn, castling, ep, half: Number(f[4] ?? 0) || 0, full: Number(f[5] ?? 1) || 1 };
}

const N_STEPS = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const K_STEPS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const ORTHO = [[1, 0], [-1, 0], [0, 1], [0, -1]];

function at(p: Position, f: number, r: number): string | null {
  return f < 0 || f > 7 || r < 0 || r > 7 ? null : (p.board[r * 8 + f] ?? ".");
}

/** Whether square `sq` is attacked by side `by`. */
export function attacked(p: Position, sq: number, by: Color): boolean {
  const f = sq % 8;
  const r = Math.floor(sq / 8);
  const mine = (piece: string | null, type: string) => piece !== null && piece !== "." && colorOf(piece) === by && piece.toLowerCase() === type;
  const dir = by === "w" ? -1 : 1;
  if (mine(at(p, f - 1, r + dir), "p") || mine(at(p, f + 1, r + dir), "p")) return true;
  for (const [df, dr] of N_STEPS) if (mine(at(p, f + df!, r + dr!), "n")) return true;
  for (const [df, dr] of K_STEPS) if (mine(at(p, f + df!, r + dr!), "k")) return true;
  const ray = (dirs: number[][], types: string) => {
    for (const [df, dr] of dirs) {
      let x = f + df!;
      let y = r + dr!;
      for (;;) {
        const q = at(p, x, y);
        if (q === null) break;
        if (q !== ".") {
          if (colorOf(q) === by && types.includes(q.toLowerCase())) return true;
          break;
        }
        x += df!;
        y += dr!;
      }
    }
    return false;
  };
  return ray(DIAG, "bq") || ray(ORTHO, "rq");
}

function kingSq(p: Position, c: Color): number {
  return p.board.indexOf(c === "w" ? "K" : "k");
}

export function inCheck(p: Position, c: Color = p.turn): boolean {
  const k = kingSq(p, c);
  return k >= 0 && attacked(p, k, c === "w" ? "b" : "w");
}

/** Pseudo-legal moves of the side to move (castling checked for attacked squares). */
function pseudo(p: Position): Move[] {
  const out: Move[] = [];
  const me = p.turn;
  const them: Color = me === "w" ? "b" : "w";
  const add = (from: number, to: number, extra: Partial<Move> = {}) => {
    const target = p.board[to] ?? ".";
    out.push({ from, to, piece: p.board[from] ?? ".", capture: target === "." ? "" : target, promotion: "", castle: "", ep: false, san: "", ...extra });
  };
  for (let sq = 0; sq < 64; sq++) {
    const piece = p.board[sq] ?? ".";
    if (colorOf(piece) !== me) continue;
    const f = sq % 8;
    const r = Math.floor(sq / 8);
    const t = piece.toLowerCase();
    const free = (x: number, y: number) => at(p, x, y) === ".";
    const enemy = (x: number, y: number) => {
      const q = at(p, x, y);
      return q !== null && q !== "." && colorOf(q) === them;
    };
    if (t === "p") {
      const dir = me === "w" ? 1 : -1;
      const last = me === "w" ? 7 : 0;
      const promo = (to: number, cap: Partial<Move> = {}) => {
        if (Math.floor(to / 8) === last) for (const q of "qrbn") add(sq, to, { ...cap, promotion: me === "w" ? q.toUpperCase() : q });
        else add(sq, to, cap);
      };
      if (free(f, r + dir)) {
        promo((r + dir) * 8 + f);
        const home = me === "w" ? 1 : 6;
        if (r === home && free(f, r + 2 * dir)) add(sq, (r + 2 * dir) * 8 + f);
      }
      for (const df of [-1, 1]) {
        const to = (r + dir) * 8 + f + df;
        if (f + df < 0 || f + df > 7) continue;
        if (enemy(f + df, r + dir)) promo(to);
        else if (to === p.ep) add(sq, to, { ep: true, capture: me === "w" ? "p" : "P" });
      }
    } else if (t === "n" || t === "k") {
      for (const [df, dr] of t === "n" ? N_STEPS : K_STEPS) {
        const x = f + df!;
        const y = r + dr!;
        if (free(x, y) || enemy(x, y)) add(sq, y * 8 + x);
      }
      if (t === "k") {
        const rank = me === "w" ? 0 : 7;
        const [kr, qr] = me === "w" ? ["K", "Q"] : ["k", "q"];
        if (sq === rank * 8 + 4 && !attacked(p, sq, them)) {
          if (p.castling.includes(kr!) && free(5, rank) && free(6, rank) && !attacked(p, rank * 8 + 5, them) && !attacked(p, rank * 8 + 6, them)) {
            add(sq, rank * 8 + 6, { castle: "K" });
          }
          if (p.castling.includes(qr!) && free(3, rank) && free(2, rank) && free(1, rank) && !attacked(p, rank * 8 + 3, them) && !attacked(p, rank * 8 + 2, them)) {
            add(sq, rank * 8 + 2, { castle: "Q" });
          }
        }
      }
    } else {
      const dirs = t === "b" ? DIAG : t === "r" ? ORTHO : [...DIAG, ...ORTHO];
      for (const [df, dr] of dirs) {
        let x = f + df!;
        let y = r + dr!;
        while (at(p, x, y) !== null) {
          if (free(x, y)) add(sq, y * 8 + x);
          else {
            if (enemy(x, y)) add(sq, y * 8 + x);
            break;
          }
          x += df!;
          y += dr!;
        }
      }
    }
  }
  return out;
}

/** The position after `m` (not checked for legality). */
export function play(p: Position, m: Move): Position {
  const b = p.board.slice();
  const piece = b[m.from] ?? ".";
  b[m.from] = ".";
  b[m.to] = m.promotion || piece;
  if (m.ep) b[m.to + (p.turn === "w" ? -8 : 8)] = ".";
  if (m.castle) {
    const rank = p.turn === "w" ? 0 : 7;
    const [rf, rt] = m.castle === "K" ? [7, 5] : [0, 3];
    b[rank * 8 + rt] = b[rank * 8 + rf] ?? ".";
    b[rank * 8 + rf] = ".";
  }
  let castling = p.castling;
  const drop = (s: string) => (castling = castling.replace(s, ""));
  if (piece === "K") (drop("K"), drop("Q"));
  if (piece === "k") (drop("k"), drop("q"));
  for (const [sq, right] of [[0, "Q"], [7, "K"], [56, "q"], [63, "k"]] as const) if (m.from === sq || m.to === sq) drop(right);
  const double = piece.toLowerCase() === "p" && Math.abs(m.to - m.from) === 16;
  return {
    board: b,
    turn: p.turn === "w" ? "b" : "w",
    castling,
    ep: double ? (m.from + m.to) / 2 : -1,
    half: piece.toLowerCase() === "p" || m.capture ? 0 : p.half + 1,
    full: p.turn === "b" ? p.full + 1 : p.full,
  };
}

/** Legal moves of the side to move. */
export function legalMoves(p: Position): Move[] {
  return pseudo(p).filter((m) => !inCheck(play(p, m), p.turn));
}

/** Applies a move written in SAN (`Nf3`, `exd5`, `O-O`, `e8=Q+`); `null` when it is not legal. */
export function applySan(p: Position, san: string): { pos: Position; move: Move } | null {
  const clean = san.replace(/[+#!?]+$/g, "").replace(/0/g, "O").replace(/e\.p\.$/, "");
  const moves = legalMoves(p);
  let found: Move[];
  if (/^O-O(-O)?$/.test(clean)) {
    const side = clean === "O-O" ? "K" : "Q";
    found = moves.filter((m) => m.castle === side);
  } else {
    const m = /^([NBRQK])?([a-h])?([1-8])?x?([a-h][1-8])(?:=?([NBRQ]))?$/.exec(clean);
    if (!m) return null;
    const type = (m[1] ?? "P").toLowerCase();
    const to = sqOf(m[4] ?? "a1");
    found = moves.filter(
      (mv) =>
        mv.to === to &&
        !mv.castle &&
        (mv.piece.toLowerCase() === type) &&
        (!m[2] || sqName(mv.from)[0] === m[2]) &&
        (!m[3] || sqName(mv.from)[1] === m[3]) &&
        (m[5] ? mv.promotion.toLowerCase() === m[5].toLowerCase() : !mv.promotion || mv.promotion.toLowerCase() === "q"),
    );
    if (found.length > 1 && !m[5]) found = found.filter((mv) => !mv.promotion || mv.promotion.toLowerCase() === "q");
  }
  if (found.length !== 1) return null;
  const move = { ...found[0]!, san };
  return { pos: play(p, move), move };
}

export interface Game {
  headers: Record<string, string>;
  start: Position;
  /** Positions after each move (index 0 is the start). */
  positions: Position[];
  moves: Move[];
  /** Comments after moves (index into `moves`, -1 before the first). */
  comments: Map<number, string>;
  /** The first move that could not be played, as written, with its number. */
  illegal: { san: string; ply: number } | null;
  result: string;
}

/** Reads a FEN position or a PGN game. `null` when it is neither. */
export function parseGame(text: string): Game | null {
  const trimmed = text.trim();
  const fenOnly = parseFen(trimmed.split(/\r?\n/)[0] ?? "");
  if (fenOnly && !/\n\s*\S/.test(trimmed)) {
    return { headers: {}, start: fenOnly, positions: [fenOnly], moves: [], comments: new Map(), illegal: null, result: "" };
  }
  const headers: Record<string, string> = {};
  const body = trimmed.replace(/^\s*\[(\w+)\s+"((?:\\.|[^"\\])*)"\]\s*$/gm, (_m, k: string, v: string) => {
    headers[k] = v.replace(/\\(.)/g, "$1");
    return "";
  });
  const start = parseFen(headers["FEN"] ?? START_FEN) ?? parseFen(START_FEN)!;
  const comments = new Map<number, string>();
  // Variations are left out; comments are kept after the move they follow.
  let text2 = body.replace(/;[^\n]*/g, "");
  for (let i = 0; i < 20 && /\([^()]*\)/.test(text2); i++) text2 = text2.replace(/\([^()]*\)/g, " ");
  const tokens = text2.match(/\{[^}]*\}|\$\d+|\d+\.(?:\.\.)?|1-0|0-1|1\/2-1\/2|\*|[^\s{}]+/g) ?? [];
  const positions = [start];
  const moves: Move[] = [];
  let pos = start;
  let illegal: Game["illegal"] = null;
  let result = headers["Result"] && headers["Result"] !== "*" ? headers["Result"] : "";
  for (const tok of tokens) {
    if (tok.startsWith("{")) {
      const c = tok.slice(1, -1).trim();
      if (c) comments.set(moves.length - 1, c);
      continue;
    }
    if (/^\$\d+$/.test(tok) || /^\d+\.(\.\.)?$/.test(tok)) continue;
    if (/^(1-0|0-1|1\/2-1\/2|\*)$/.test(tok)) {
      if (tok !== "*") result = tok;
      continue;
    }
    const san = tok.replace(/^\d+\.(\.\.)?/, "");
    if (!san || illegal) continue;
    const r = applySan(pos, san);
    if (!r) {
      illegal = { san, ply: moves.length };
      continue;
    }
    pos = r.pos;
    moves.push(r.move);
    positions.push(pos);
  }
  if (moves.length === 0 && Object.keys(headers).length === 0) return null;
  return { headers, start, positions, moves, comments, illegal, result };
}
