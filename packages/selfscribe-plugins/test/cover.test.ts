// @vitest-environment happy-dom
// `cover`: the title block at the head of a report or a proposal.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CSS } from "../src/client/cover.css.js";
import { createCoverClient, parseCover } from "../src/client/cover.js";

const draw = (text: string) => {
  const pre = document.createElement("pre");
  pre.textContent = text;
  document.body.append(pre);
  void createCoverClient().hydrate(pre, {} as never);
  return pre;
};
const texts = (el: Element, sel: string) => Array.from(el.querySelectorAll(sel)).map((n) => n.textContent);

const bridge = "Harbour footbridge\nA proposal for the Harbour Trust\nPrepared by: Okafor & Lind\nDate: 3 March 2026\nVersion: 1.2 | draft for comment\nReference: HT-2026-014\nConfidential";

describe("cover", () => {
  it("reads the title, the subtitle, each detail with its note, and the marking", () => {
    const c = parseCover(bridge);
    expect(c.problems).toEqual([]);
    expect(c.layout).toBe("left");
    expect([c.title, c.subtitle]).toEqual(["Harbour footbridge", "A proposal for the Harbour Trust"]);
    expect(c.details.map((d) => [d.label, d.value, d.note])).toEqual([
      ["Prepared by", "Okafor & Lind", ""],
      ["Date", "3 March 2026", ""],
      ["Version", "1.2", "draft for comment"],
      ["Reference", "HT-2026-014", ""],
    ]);
    expect(c.markings).toEqual(["Confidential"]);
  });

  it("knows the arrangements and the markings however they are written", () => {
    expect(parseCover("centred\nAnnual report").layout).toBe("centred");
    expect(parseCover("Annual report\nCentered").layout).toBe("centred");
    expect(parseCover("BANNER\nAnnual report").layout).toBe("banner");
    const c = parseCover("# Annual report\nDraft for comment\nINTERNAL\nTime: 10:30 | Hall B");
    expect(c.title).toBe("Annual report");
    expect(c.markings).toEqual(["Draft for comment", "INTERNAL"]);
    expect(c.details[0]).toMatchObject({ label: "Time", value: "10:30", note: "Hall B" });
    // A long line that starts with one of the words is the subtitle, not a marking; the first line is always the title.
    const d = parseCover("Confidential\nPublic consultation on the new library opening hours");
    expect([d.title, d.subtitle, d.markings]).toEqual(["Confidential", "Public consultation on the new library opening hours", []]);
  });

  it("says what it cannot read in plain words, and keeps the rest", () => {
    const c = parseCover("Harbour footbridge\nA proposal\n  Second subtitle\nDate: 3 March 2026\nby the river");
    expect(c.problems.map((p) => p.line)).toEqual([3, 5]);
    expect(c.problems[0]?.message).toBe('write a detail as  Label: value  ("Second subtitle" has no colon)');
    expect(c.subtitle).toBe("A proposal");
    expect(c.details).toHaveLength(1);
  });

  it("draws the title as a heading, the subtitle, a rule, the details and a marking", () => {
    const el = draw(bridge);
    expect(el.classList.contains("selfp-cover")).toBe(true);
    expect(el.getAttribute("contenteditable")).toBe("false");
    expect(el.getAttribute("data-cv-layout")).toBe("left");
    const box = el.querySelector(".selfp-cv-box") as Element;
    expect(box.className).toBe("selfp-cv-box is-left is-many");
    expect(box.getAttribute("aria-label")).toBe("Title page: Harbour footbridge");
    const title = el.querySelector(".selfp-cv-title") as Element;
    expect([title.textContent, title.getAttribute("role"), title.getAttribute("aria-level")]).toEqual(["Harbour footbridge", "heading", "1"]);
    expect(el.querySelector(".selfp-cv-sub")?.textContent).toBe("A proposal for the Harbour Trust");
    expect(el.querySelector(".selfp-cv-rule")?.getAttribute("aria-hidden")).toBe("true");
    expect(texts(el, "dt")).toEqual(["Prepared by", "Date", "Version", "Reference"]);
    expect(texts(el, "dd")).toEqual(["Okafor & Lind", "3 March 2026", "1.2 draft for comment", "HT-2026-014"]);
    expect(el.querySelector("dd .selfp-cv-note")?.textContent).toBe("draft for comment");
    expect(el.querySelector(".selfp-cv-head > .selfp-cv-marks .selfp-cv-mark.is-guarded")?.textContent).toBe("Confidential");
  });

  it("draws a banner without the rule, and looks composed with a title alone", () => {
    const el = draw("banner\nKit policy\nOwner: Secretary\nInternal");
    expect(el.querySelector(".selfp-cv-box")?.className).toBe("selfp-cv-box is-banner");
    expect(el.querySelector(".selfp-cv-rule")).toBeNull();
    expect(el.querySelector(".selfp-cv-mark")?.className).toBe("selfp-cv-mark");
    const alone = draw("Harbour footbridge");
    expect(Array.from((alone.querySelector(".selfp-cv-box") as Element).children).map((c) => c.className)).toEqual(["selfp-cv-head", "selfp-cv-rule"]);
    expect(alone.querySelector(".selfp-cv-sub, dl, .selfp-cv-marks")).toBeNull();
  });

  it("takes eight details, and a centred page breaks after itself in print when it comes first", () => {
    const eight = Array.from({ length: 8 }, (_, i) => `Detail ${i + 1}: value ${i + 1}`).join("\n");
    const el = draw(`centred\nAnnual report 2025\nRiverside Community Clinic\n${eight}`);
    expect(el.getAttribute("data-cv-layout")).toBe("centred");
    expect(el.querySelectorAll(".selfp-cv-d")).toHaveLength(8);
    expect(CSS).toContain('.selfp-cover[data-cv-layout="centred"]:first-child{break-after:page');
    expect(CSS).toContain("font-family:var(--doc-font-heading,inherit)");
  });

  it("leaves text with no title alone, and every example reads without a problem", () => {
    expect(draw("").classList.contains("selfp-cover")).toBe(false);
    expect(draw("centred").classList.contains("selfp-cover")).toBe(false);
    const meta = JSON.parse(readFileSync("blocks-meta/cover.json", "utf8")) as { examples: { body: string }[] };
    for (const ex of meta.examples) {
      const c = parseCover(ex.body);
      expect(c.problems).toEqual([]);
      expect(c.subtitle).not.toBe("");
      expect(c.markings).toHaveLength(1);
    }
  });
});
