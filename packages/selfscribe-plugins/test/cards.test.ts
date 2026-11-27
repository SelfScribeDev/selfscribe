// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { bestHand, blackjack, compareScores, parseCard, parseTable, score5, type Card } from "../src/client/cards-rules.js";
import { createCardsClient } from "../src/client/cards.js";

const hand = (s: string): Card[] => s.split(" ").map((w) => parseCard(w) as Card);

describe("playing cards (v1.5 X16)", () => {
  it("reads cards in letters, tens and suit symbols, and cards face down", () => {
    expect(parseCard("As")).toMatchObject({ rank: 14, suit: "s" });
    expect(parseCard("10h")).toMatchObject({ rank: 10, suit: "h" });
    expect(parseCard("Td")).toMatchObject({ rank: 10, suit: "d" });
    expect(parseCard("Q♣")).toMatchObject({ rank: 12, suit: "c" });
    expect(parseCard("??")).toMatchObject({ rank: 0, suit: null });
    expect(parseCard("Zz")).toBeNull();
  });

  it("names poker hands and orders them", () => {
    expect(score5(hand("Ah Kh Qh Jh 10h")).name).toBe("Royal flush");
    expect(score5(hand("5c 4d 3h 2s Ac")).name).toBe("Straight, five high");
    expect(score5(hand("3c 3d 3s 9h 9d")).name).toBe("Full house, threes full of nines");
    expect(score5(hand("Qs Qd 4c 4h 8s")).name).toBe("Two pair, queens and fours");
    expect(score5(hand("2h 5h 8h Jh Kh")).name).toBe("Flush, king high");
    const pairAces = score5(hand("As Ad 9c 7h 2s"));
    const pairKings = score5(hand("Ks Kd Qc Jh 10s"));
    expect(compareScores(pairAces, pairKings)).toBeGreaterThan(0);
    // The kicker breaks a tie.
    expect(compareScores(score5(hand("As Ad Kc 7h 2s")), score5(hand("Ah Ac Qd 7s 2c")))).toBeGreaterThan(0);
  });

  it("finds the best five of seven", () => {
    const best = bestHand(hand("Ks Kc Ah Kd 7s 7c Kh"));
    expect(best?.name).toBe("Four kings");
    expect(bestHand(hand("As Ad"))).toBeNull();
  });

  it("counts blackjack totals with soft aces", () => {
    expect(blackjack(hand("As 7d"))).toMatchObject({ total: 18, soft: true, bust: false });
    expect(blackjack(hand("9c 4h 10s"))).toMatchObject({ total: 23, bust: true });
    expect(blackjack(hand("Ac Kd"))).toMatchObject({ total: 21, natural: true });
    expect(blackjack(hand("Ac Ad 9s"))).toMatchObject({ total: 21, soft: true });
  });

  it("parses a table: title, pot, streets, hands with notes, rows and notes", () => {
    const t = parseTable("title: River\npot: 50\nboard: Ah Kd 7s | 7c | Kh\nhand Ana: As Ad | slow\nhand Bo: Ks Kc\n2c 3c\nNice hand.\n");
    expect(t.game).toBe("holdem");
    expect(t.streets.map((s) => s.length)).toEqual([3, 1, 1]);
    expect(t.hands.map((h) => h.name)).toEqual(["Ana", "Bo", ""]);
    expect(t.hands[0]?.note).toBe("slow");
    expect(t.notes).toEqual(["Nice hand."]);
  });

  it("draws the table, steps back through the streets and marks the winner at the river", async () => {
    const el = document.createElement("pre");
    el.setAttribute("data-self-plugin", "cards");
    el.textContent = "board: Ah Kd 7s | 7c | Kh\nhand Ana: As Ad\nhand Bo: Ks Kc\n";
    document.body.replaceChildren(el);
    await createCardsClient().hydrate(el, { name: "cards", root: document.body, warnOnce: () => undefined });
    expect(el.querySelector(".is-win .selfp-cards-name")?.textContent).toBe("Bo");
    expect(el.querySelector(".selfp-cards-street")?.textContent).toBe("River");
    (el.querySelector('[aria-label="Previous street"]') as HTMLButtonElement).click();
    expect(el.querySelector(".selfp-cards-street")?.textContent).toBe("Turn");
    expect(el.querySelector(".is-win")).toBeNull();
    expect(el.querySelectorAll(".selfp-cards-hidden .selfp-card-back")).toHaveLength(1);
  });
});

describe("flashcards", () => {
  it("reads a deck: its name and a card per line, with :: or |", async () => {
    const { parseDeck } = await import("../src/client/flashcards.js");
    const deck = parseDeck("# Capitals\nPortugal :: Lisbon\nNorway | Oslo\nnot a card\n\nC++ :: a language :: with colons");
    expect(deck.title).toBe("Capitals");
    expect(deck.cards.map(({ q, a }) => ({ q, a }))).toEqual([
      { q: "Portugal", a: "Lisbon" },
      { q: "Norway", a: "Oslo" },
      { q: "C++", a: "a language :: with colons" },
    ]);
    expect(deck.cards.map((c) => c.sched)).toEqual([null, null, null]);
  });
});
