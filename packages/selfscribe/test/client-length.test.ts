// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { cutOut, dropsIn, foldIn, isEnglish, planOf, setLength, settle, shorter, unfoldIn } from "../src/client/length.js";

const LETTER =
  "I hope this letter finds you well. I am writing to let you know that the boiler, which was installed by our engineer, has unfortunately failed its annual safety check. The law says that it must not be used until it has been repaired. We have ordered a completely new valve, and it is coming on Thursday 15 January.";

describe("shorter", () => {
  it("leaves the text alone at 0 and takes more at every step", () => {
    expect(shorter(LETTER, 0)).toBe(LETTER);
    let last = LETTER.length;
    for (const at of [20, 40, 60, 80, 100]) {
      const s = shorter(LETTER, at);
      expect(s.length).toBeLessThanOrEqual(last);
      expect(s).not.toMatch(/ {2}| [.,;:!?]|^ |, ?[.,]/);
      last = s.length;
    }
    expect(shorter(LETTER, 40)).toBe("The boiler has failed its annual safety check. The law says that it must not be used until it has been repaired. We have ordered a completely new valve, and it is coming on Thursday 15 January.");
  });

  it("keeps what changes the meaning", () => {
    for (const [text, part] of [
      ["You must not drink very much.", "must not drink very much"],
      ["We don't really want it.", "don't really want it"],
      ["It was not unreasonably withheld.", "not unreasonably withheld"],
      ["Pay 40 pounds by 3 May at the latest.", "Pay 40 pounds by 3 May"],
      ["We met The Times editor.", "The Times"],
      ["It costs 20 pounds a month.", "20 pounds a month"],
      ["Take one tablet twice a day.", "Take one tablet twice a day."],
      ["Call us as soon as you can.", "as soon as you can"],
      ["Some people were late.", "Some people were late."],
      ["Drive carefully.", "Drive carefully."],
      ["We pay the rent.", "We pay"],
      ["He said “this is really very good” to me.", "“this is really very good”"],
      ["The family will supply the paint.", "amily will supply"],
      ["Bring the tent (not the small one).", "(not small one)"],
    ] as const)
      expect(shorter(text, 100)).toContain(part);
  });

  it("tidies the commas, the capital and the full stop", () => {
    expect(shorter("Unfortunately, the bus is late.", 20)).toBe("The bus is late.");
    expect(shorter("It is, however, a long way.", 20)).toBe("It is a long way.");
    expect(shorter("I hope you are well. The bus is late.", 20)).toBe("The bus is late.");
    expect(shorter("The very old bridge is unsafe.", 100)).toBe("Old bridge unsafe.");
    expect(shorter("Really.", 100)).toBe("Really.");
    expect(shorter("He spoke very, very quickly.", 20)).toBe("He spoke quickly.");
    expect(shorter("It is not very, very good.", 20)).toBe("It is not very good.");
    expect(shorter("Unfortunately (as you know), we lost.", 40)).toBe("We lost.");
    expect(shorter("The cat, who was young, however, did not.", 20)).toBe("The cat, who was young, did not.");
    expect(shorter("Simply put, the plan failed.", 20)).toBe("The plan failed.");
  });

  it("says long things in short words", () => {
    expect(shorter("Due to the fact that it rained, we left prior to lunch.", 20)).toBe("Because it rained, we left before lunch.");
  });

  it("drops the sentences that only add detail, and keeps what a reader has to do", () => {
    const text =
      "The path will be shut for six weeks. Walkers often ask about it. For example, 12 people wrote last year. The work starts on 18 January. It costs 900 pounds. You must not climb the fence. It is not safe. Any questions? A map is by the gate.";
    expect(shorter(text, 40)).toBe(text);
    expect(shorter(text, 60)).toBe("The path will be shut for six weeks. The work starts on 18 January. It costs 900 pounds. You must not climb the fence. It is not safe. Any questions?");
    expect(shorter(text, 80)).toBe("The path will be shut for six weeks. The work starts on 18 January. You must not climb the fence. It is not safe. Any questions?");
  });

  it("keeps the sentence another one leans on, and the first that says something", () => {
    expect(shorter("The key is new. The old lock had rusted. It must be kept dry.", 80)).toBe("The key is new. The old lock had rusted. It must be kept dry.");
    expect(shorter("Good news! The bridge is open again. Everyone is pleased.", 60)).toBe("Good news! The bridge is open again.");
    expect(shorter("I hope you are well. The bus is late. Mr. Smith left. It rained.", 80)).toBe("The bus is late.");
    expect(shorter("One line is here now.\n\nThe next part has its own first line. It stays there.", 80)).toBe("One line is here now.\n\nThe next part has its own first line.");
  });

  it("lets a sentence go with the short words put in it", () => {
    const text = "The bus is late. Folk stood about due to the fact that it rained.";
    expect(shorter(text, 40)).toBe("The bus is late. Folk stood about because it rained.");
    expect(shorter(text, 80)).toBe("The bus is late.");
  });

  it("follows what a rule decided, in any language", () => {
    const text = "Das Boot ist alt (sehr alt) und schön.";
    const parts = [{ from: 17, to: 27, step: 2 as const }];
    expect(shorter(text, 40, { parts, words: false })).toBe("Das Boot ist alt und schön.");
    expect(planOf(text, { words: false }).folds).toEqual([]);
    expect(isEnglish(LETTER)).toBe(true);
    expect(isEnglish("Das alte Boot liegt im Hafen und wartet an der Mole auf den Frühling.")).toBe(false);
  });
});

describe("a page", () => {
  const page = (html: string): HTMLElement => {
    const el = document.createElement("div");
    el.innerHTML = html;
    document.body.append(el);
    return el;
  };
  const drops: Record<string, string> = { aside: "1", more: "3", kept: "never" };
  const dropOf = (el: Element): string => drops[el.className] ?? "";
  /** What is still there after `step` steps. */
  const seen = (el: HTMLElement, step: number): string => {
    const copy = el.cloneNode(true) as HTMLElement;
    for (const x of Array.from(copy.querySelectorAll<HTMLElement>(".self-rise"))) if (Number(x.style.getPropertyValue("--self-at")) <= step) x.before(x.dataset["cap"] ?? "");
    for (const x of Array.from(copy.querySelectorAll("[data-self-at]"))) if (Number(x.getAttribute("data-self-at")) <= step) x.remove();
    return (copy.textContent ?? "").replace(/\s+/g, " ").trim();
  };

  it("folds words over the borders of elements, and what a rule drops", () => {
    const el = page('<h2>The very big job</h2><p>The boat is <a href="#">really quite</a> old <span class="aside">(so I am told)</span> and <b>very</b> wet.</p><p class="more">All about the paint.</p><p><span class="kept">The very best</span> is a <code>the</code> here.</p>');
    const before = el.innerHTML;
    const { left } = foldIn(el, { words: true, dropOf });
    expect(el.textContent).toBe(page(before).textContent);
    expect(seen(el, 1)).toBe("The very big jobThe boat is old and very wet.All about the paint.The very best is a the here.");
    expect(seen(el, 5)).toBe("The very big jobBoat old and very wet.The very best the here.");
    expect(left[0]).toBeGreaterThan(left[5]);
    expect(left[5]).toBeGreaterThan(8);
    unfoldIn(el);
    expect(el.innerHTML).toBe(before);
  });

  it("reads the language of the prose, not of the styles beside it", () => {
    const el = page(`<style>${".a { color: red; margin: 0 }\n".repeat(200)}</style><p>The boat is really old and it is not for sale.</p>`);
    foldIn(el, { dropOf });
    expect(seen(el.querySelector("p") as HTMLElement, 1)).toBe("The boat is old and it is not for sale.");
  });

  it("moves with one property on the page around it", () => {
    const el = page("<p>The boat is really old.</p>");
    foldIn(el, { words: true, dropOf });
    setLength(el, 50);
    expect(el.style.getPropertyValue("--self-length")).toBe("50");
    expect(el.dataset["selfLength"]).toBe("2");
    setLength(el, 0);
    expect(el.hasAttribute("data-self-length")).toBe(false);
  });

  it("gives a letter its capital even where the letter folds later", () => {
    const el = page("<p>Unfortunately, a new valve is late.</p>");
    foldIn(el, { words: true, dropOf });
    expect(Array.from(el.querySelectorAll(".self-rise")).map((r) => r.getAttribute("data-cap"))).toEqual(["A", "N"]);
    expect(el.textContent).toBe("Unfortunately, a new valve is late.");
  });

  it("can be made short for good, with the drops read from the CSS", () => {
    const el = page('<p>Unfortunately, a boat <span class="aside">(ours)</span> is late due to the fact that it leaks, says <span class="pic">the butler</span>.</p><p class="more">More.</p>');
    foldIn(el, { words: true, dropOf: dropsIn(".aside { --drop: 1; color: red }\n.more { opacity: 1; --drop: 3 }\n.kept { --drop: never }\n.pic { --draw: cover; font-family: x }") });
    settle(el, 60);
    expect(el.innerHTML).toBe('<p>A boat is late because it leaks, says <span class="pic">the butler</span>.</p>');
  });

  it("takes a paragraph out whose rule says so, and the marks of what is left stay", () => {
    const el = page('<p>A boat <span class="aside">(ours)</span> is late.</p><ul><li><span class="aside">Ours.</span></li><li>Theirs.</li></ul>');
    foldIn(el, { words: true, dropOf });
    settle(el, 100);
    expect(el.innerHTML).toBe("<p>Boat late.</p><ul><li>Theirs.</li></ul>");
  });

  it("copies what is seen, with the words that stand for others", () => {
    const el = page("<p>Due to the fact that it rained, we left prior to lunch.</p>");
    foldIn(el, { words: true, dropOf });
    const range = document.createRange();
    const texts = Array.from((el.firstElementChild as Element).childNodes).filter((n) => n.nodeType === 3);
    // No empty pieces are left lying about.
    expect(texts.every((t) => (t as Text).data)).toBe(true);
    range.setStart(texts[0] as Text, 0);
    range.setEnd(texts[texts.length - 1] as Text, (texts[texts.length - 1] as Text).data.length);
    expect(cutOut(range, 20).textContent).toBe("Because it rained, we left before lunch.");
  });

  it("leaves other people's words, tables and code alone", () => {
    const el = page("<blockquote><p>The boat is really old.</p></blockquote><table><tr><td>The very old</td></tr></table><pre>the very</pre>");
    const before = el.innerHTML;
    foldIn(el, { words: true, dropOf });
    expect(el.innerHTML).toBe(before);
  });
});
