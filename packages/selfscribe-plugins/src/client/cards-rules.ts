/**
 * Playing cards (v1.5 X16): the notation of a ```cards block, and the scoring the plugin shows.
 *
 *   title: The river decides
 *   game: holdem                  (holdem | poker | blackjack | none; a board means holdem)
 *   board: Ah Kd 7s | 2c | Qh     (`|` splits the streets: flop, turn, river)
 *   hand Alice: As Ks | raises
 *   hand Bob: 7h 7d
 *   pot: 1,250
 *   Anything else is a note.
 *
 * A card is a rank (A K Q J T 10 9 … 2) and a suit (s h d c, or ♠ ♥ ♦ ♣); `??`, `xx` or `*`
 * is a card face down. Lines of cards alone (no label) are shown as rows.
 */

export type Suit = "s" | "h" | "d" | "c";

export interface Card {
  /** 2..14 (ace high), 0 for a card face down. */
  rank: number;
  suit: Suit | null;
  /** As written. */
  text: string;
}

export interface Hand {
  name: string;
  cards: Card[];
  note: string;
}

export interface Table {
  title: string;
  game: "holdem" | "poker" | "blackjack" | "none";
  /** Board cards per street (flop, turn, river…), empty without a board. */
  streets: Card[][];
  hands: Hand[];
  pot: string;
  notes: string[];
  /** Cards (or words) that are not cards: shown as a warning. */
  bad: string[];
}

const SUITS: Record<string, Suit> = { s: "s", h: "h", d: "d", c: "c", "♠": "s", "♥": "h", "♦": "d", "♣": "c", "♤": "s", "♡": "h", "♢": "d", "♧": "c" };
const RANKS: Record<string, number> = { a: 14, k: 13, q: 12, j: 11, t: 10, "10": 10, "9": 9, "8": 8, "7": 7, "6": 6, "5": 5, "4": 4, "3": 3, "2": 2, "1": 14 };

/** A card from its text, or null. */
export function parseCard(word: string): Card | null {
  const w = word.trim();
  if (/^(\?\?|xx|x|\*|🂠)$/i.test(w)) return { rank: 0, suit: null, text: w };
  const m = /^(10|[akqjt2-9])(.)$/i.exec(w) ?? /^(10|[akqjt2-9])([♠♥♦♣♤♡♢♧])$/iu.exec(w);
  if (!m) return null;
  const rank = RANKS[(m[1] as string).toLowerCase()];
  const suit = SUITS[(m[2] as string).toLowerCase()];
  if (!rank || !suit) return null;
  return { rank, suit, text: w };
}

function cardsOf(text: string, bad: string[]): Card[] {
  const out: Card[] = [];
  for (const w of text.split(/[\s,]+/).filter(Boolean)) {
    const c = parseCard(w);
    if (c) out.push(c);
    else bad.push(w);
  }
  return out;
}

/** Reads a ```cards block. */
export function parseTable(src: string): Table {
  const t: Table = { title: "", game: "none", streets: [], hands: [], pot: "", notes: [], bad: [] };
  let gameSet = false;
  for (const raw of src.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const kv = /^([a-z][\w -]*?)\s*:\s*(.*)$/i.exec(line);
    const key = kv?.[1]?.toLowerCase() ?? "";
    const value = kv?.[2] ?? "";
    if (kv && key === "title") t.title = value;
    else if (kv && key === "game") {
      const g = value.trim().toLowerCase().replace(/[^a-z]/g, "");
      t.game = g === "blackjack" || g === "twentyone" ? "blackjack" : g === "poker" || g === "fivecard" || g === "draw" ? "poker" : g === "holdem" || g === "texasholdem" || g === "omaha" ? "holdem" : "none";
      gameSet = true;
    } else if (kv && key === "board") t.streets = value.split("|").map((part) => cardsOf(part, t.bad)).filter((s) => s.length > 0);
    else if (kv && key === "pot") t.pot = value;
    else if (kv && (key.startsWith("hand") || key.startsWith("player") || key === "dealer" || key === "you")) {
      const name = key.startsWith("hand") || key.startsWith("player") ? key.replace(/^(hand|player)\s*/, "") || `Hand ${t.hands.length + 1}` : key;
      const label = (kv[1] as string).replace(/^(hand|player)\s*/i, "");
      const [cards, ...note] = value.split("|");
      t.hands.push({ name: label || name, cards: cardsOf(cards ?? "", t.bad), note: note.join("|").trim() });
    } else {
      // A line of cards alone is a row; anything else is a note.
      const words = line.split(/[\s,]+/);
      if (words.length > 0 && words.every((w) => parseCard(w) !== null)) t.hands.push({ name: "", cards: words.map((w) => parseCard(w) as Card), note: "" });
      else t.notes.push(line);
    }
  }
  if (!gameSet && t.streets.length > 0) t.game = "holdem";
  return t;
}

// ------------------------------------------------------------------ poker

export const CATEGORY = ["High card", "Pair", "Two pair", "Three of a kind", "Straight", "Flush", "Full house", "Four of a kind", "Straight flush"] as const;

export interface Score {
  /** 0 (high card) .. 8 (straight flush). */
  category: number;
  /** Category, then the ranks that break ties, in order. */
  key: number[];
  /** The five cards that make it. */
  best: Card[];
  name: string;
}

const RANK_WORD: Record<number, [string, string]> = {
  14: ["ace", "aces"],
  13: ["king", "kings"],
  12: ["queen", "queens"],
  11: ["jack", "jacks"],
  10: ["ten", "tens"],
  9: ["nine", "nines"],
  8: ["eight", "eights"],
  7: ["seven", "sevens"],
  6: ["six", "sixes"],
  5: ["five", "fives"],
  4: ["four", "fours"],
  3: ["three", "threes"],
  2: ["two", "twos"],
};
const one = (r: number): string => RANK_WORD[r]?.[0] ?? String(r);
const many = (r: number): string => RANK_WORD[r]?.[1] ?? String(r);

/** The score of exactly five cards. */
export function score5(cards: Card[]): Score {
  const ranks = cards.map((c) => c.rank).sort((a, b) => b - a);
  const counts = new Map<number, number>();
  for (const r of ranks) counts.set(r, (counts.get(r) ?? 0) + 1);
  // Groups by size, then rank: [[3, 7], [2, 14]] for sevens full of aces.
  const groups = [...counts.entries()].map(([r, n]) => [n, r] as [number, number]).sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  const flush = cards.every((c) => c.suit === cards[0]?.suit);
  const uniq = [...new Set(ranks)];
  let high = 0;
  if (uniq.length === 5) {
    if ((uniq[0] as number) - (uniq[4] as number) === 4) high = uniq[0] as number;
    else if (uniq.join() === "14,5,4,3,2") high = 5; // the wheel
  }
  const g = (i: number): number => groups[i]?.[1] ?? 0;
  let category: number;
  let key: number[];
  let name: string;
  if (high && flush) {
    category = 8;
    key = [high];
    name = high === 14 ? "Royal flush" : `Straight flush, ${one(high)} high`;
  } else if (groups[0]?.[0] === 4) {
    category = 7;
    key = [g(0), g(1)];
    name = `Four ${many(g(0))}`;
  } else if (groups[0]?.[0] === 3 && groups[1]?.[0] === 2) {
    category = 6;
    key = [g(0), g(1)];
    name = `Full house, ${many(g(0))} full of ${many(g(1))}`;
  } else if (flush) {
    category = 5;
    key = ranks;
    name = `Flush, ${one(ranks[0] as number)} high`;
  } else if (high) {
    category = 4;
    key = [high];
    name = `Straight, ${one(high)} high`;
  } else if (groups[0]?.[0] === 3) {
    category = 3;
    key = [g(0), g(1), g(2)];
    name = `Three ${many(g(0))}`;
  } else if (groups[0]?.[0] === 2 && groups[1]?.[0] === 2) {
    category = 2;
    key = [g(0), g(1), g(2)];
    name = `Two pair, ${many(g(0))} and ${many(g(1))}`;
  } else if (groups[0]?.[0] === 2) {
    category = 1;
    key = [g(0), g(1), g(2), g(3)];
    name = `Pair of ${many(g(0))}`;
  } else {
    category = 0;
    key = ranks;
    name = `${one(ranks[0] as number).replace(/^./, (c) => c.toUpperCase())} high`;
  }
  return { category, key: [category, ...key], best: cards, name };
}

export function compareScores(a: Score, b: Score): number {
  for (let i = 0; i < Math.max(a.key.length, b.key.length); i++) {
    const d = (a.key[i] ?? 0) - (b.key[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/** The best five of up to seven face-up cards; null with fewer than five. */
export function bestHand(cards: Card[]): Score | null {
  const up = cards.filter((c) => c.rank > 0);
  if (up.length < 5) return null;
  let best: Score | null = null;
  const n = up.length;
  for (let a = 0; a < n; a++)
    for (let b = a + 1; b < n; b++)
      for (let c = b + 1; c < n; c++)
        for (let d = c + 1; d < n; d++)
          for (let e = d + 1; e < n; e++) {
            const s = score5([up[a], up[b], up[c], up[d], up[e]] as Card[]);
            if (!best || compareScores(s, best) > 0) best = s;
          }
  return best;
}

/** What a hand has before five cards are out: a pair, or its high card. */
export function earlyName(cards: Card[]): string {
  const up = cards.filter((c) => c.rank > 0);
  if (up.length === 0) return "";
  const counts = new Map<number, number>();
  for (const c of up) counts.set(c.rank, (counts.get(c.rank) ?? 0) + 1);
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const [r, n] = top[0] as [number, number];
  if (n >= 3) return `Three ${many(r)}`;
  if (n === 2) return top[1]?.[1] === 2 ? `Two pair, ${many(r)} and ${many(top[1][0])}` : `Pair of ${many(r)}`;
  return `${one(Math.max(...up.map((c) => c.rank))).replace(/^./, (c) => c.toUpperCase())} high`;
}

// ------------------------------------------------------------------ blackjack

/** A blackjack total: aces count 11 while that stays at 21 or under ("soft"). */
export function blackjack(cards: Card[]): { total: number; soft: boolean; bust: boolean; natural: boolean } {
  let total = 0;
  let aces = 0;
  const up = cards.filter((c) => c.rank > 0);
  for (const c of up) {
    if (c.rank === 14) {
      aces++;
      total += 11;
    } else total += Math.min(10, c.rank);
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces--;
  }
  return { total, soft: aces > 0, bust: total > 21, natural: up.length === 2 && total === 21 };
}

/** How a card reads aloud: "ace of spades". */
export function cardName(c: Card): string {
  if (c.rank === 0) return "a card face down";
  const suit = { s: "spades", h: "hearts", d: "diamonds", c: "clubs" }[c.suit as Suit];
  return `${one(c.rank)} of ${suit}`;
}
