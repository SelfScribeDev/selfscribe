// @vitest-environment happy-dom
// `approvals`: who prepared, reviewed and approved a document, and who has signed.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createApprovalsClient, isDate, parseApprovals, summaryOf } from "../src/client/approvals.js";

const draw = (text: string) => {
  const pre = document.createElement("pre");
  pre.textContent = text;
  document.body.append(pre);
  void createApprovalsClient().hydrate(pre, {} as never);
  return pre;
};
const texts = (el: Element, sel: string) => Array.from(el.querySelectorAll(sel)).map((n) => n.textContent);

const report = "Prepared by: Ana Ruiz | Finance lead | 3 March 2026\nReviewed by: Ben Marsh | Operations | 5 March 2026\nApproved by: Chloe Adeyemi | Managing director\nApproved by: | Chair of the board";

describe("approvals", () => {
  it("reads each role's name, title and date, and whether it is signed, awaiting or open", () => {
    const a = parseApprovals(report);
    expect(a.problems).toEqual([]);
    expect(a.stacked).toBe(false);
    expect(a.rows.map((r) => [r.role, r.name, r.title, r.date, r.state])).toEqual([
      ["Prepared by", "Ana Ruiz", "Finance lead", "3 March 2026", "signed"],
      ["Reviewed by", "Ben Marsh", "Operations", "5 March 2026", "signed"],
      ["Approved by", "Chloe Adeyemi", "Managing director", "", "waiting"],
      ["Approved by", "", "Chair of the board", "", "open"],
    ]);
    expect(summaryOf(a)).toBe("2 of 4 signed");
  });

  it("knows dates as people write them, and status words in place of a date", () => {
    expect(["3 March 2026", "2026-03-05", "3/3/2026", "5th March", "Mar 2026"].map(isDate)).toEqual([true, true, true, true, true]);
    expect(["Operations", "Managing director", "Chair", "March", "Head of IT"].map(isDate)).toEqual([false, false, false, false, false]);
    const a = parseApprovals("> Approved by: Chloe | 9 April 2026 | Director\nBoard: Sam | declined 10 April 2026\nLegal: | Counsel | withdrawn\nAudit: Ravi | signed\nTax: Lee | awaiting\nBuyer: Jo | Approved supplier");
    expect(a.rows.map((r) => [r.state, r.date, r.title])).toEqual([
      ["signed", "9 April 2026", "Director"],
      ["declined", "10 April 2026", ""],
      ["withdrawn", "", "Counsel"],
      ["signed", "", ""],
      ["waiting", "", ""],
      ["waiting", "", "Approved supplier"],
    ]);
    expect(a.rows[0]?.lit).toBe(true);
    // A withdrawn slot is not counted among those to sign.
    expect(summaryOf(a)).toBe("2 of 5 signed, 1 declined, 1 withdrawn");
  });

  it("says what it cannot read in plain words, and keeps the rest", () => {
    const a = parseApprovals("# Sign-off\nApproved by Chloe\nReviewed by: Ben | Operations | soon\n\tApproved by:   | Chair | 3 March 2026\nstacked");
    expect(a.title).toBe("Sign-off");
    expect(a.stacked).toBe(true);
    expect(a.problems.map((p) => p.line)).toEqual([2, 3, 4]);
    expect(a.problems[0]?.message).toBe('write a sign-off as  Approved by: Name | title | date  ("Approved by Chloe" has no colon after the role)');
    expect(a.problems[1]?.message).toBe('"soon" is not a date or a status: write  Reviewed by: Name | title | 3 March 2026');
    expect(a.problems[2]?.message).toContain('"Approved by" is signed but has no name');
    expect(a.rows.map((r) => r.state)).toEqual(["waiting", "open"]);
  });

  it("draws a cell a role, with a tick and the date, a line to sign on, or lines for a blank slot", () => {
    const el = draw(report);
    expect(el.classList.contains("selfp-approvals")).toBe(true);
    expect(el.getAttribute("contenteditable")).toBe("false");
    const grid = el.querySelector<HTMLElement>(".selfp-ap-grid") as HTMLElement;
    expect(grid.getAttribute("role")).toBe("list");
    expect(grid.style.getPropertyValue("--ap-n")).toBe("4");
    expect(texts(el, ".selfp-ap-role")).toEqual(["Prepared by", "Reviewed by", "Approved by", "Approved by"]);
    const cells = Array.from(el.querySelectorAll(".selfp-ap-cell"));
    expect(cells.map((c) => c.className)).toEqual(["selfp-ap-cell is-signed", "selfp-ap-cell is-signed", "selfp-ap-cell is-waiting", "selfp-ap-cell is-open"]);
    expect(cells[0]?.querySelector(".selfp-ap-state")?.textContent).toBe("✓3 March 2026");
    expect(cells[0]?.querySelector(".selfp-ap-mark")?.getAttribute("aria-hidden")).toBe("true");
    expect(cells[2]?.querySelector(".selfp-ap-wait")?.textContent).toBe("awaiting");
    expect(texts(cells[2] as Element, ".selfp-ap-under")).toEqual(["signature", "date"]);
    expect(texts(cells[3] as Element, ".selfp-ap-under")).toEqual(["Chair of the board", "signature", "date"]);
    expect(cells[3]?.querySelector(".selfp-ap-name")).toBeNull();
    expect(cells.map((c) => c.getAttribute("aria-label"))).toEqual([
      "Prepared by: Ana Ruiz, Finance lead, signed 3 March 2026",
      "Reviewed by: Ben Marsh, Operations, signed 5 March 2026",
      "Approved by: Chloe Adeyemi, Managing director, awaiting signature",
      "Approved by: no name yet, Chair of the board, to be filled in and signed",
    ]);
    expect(el.querySelector(".selfp-ap-sum")?.textContent).toBe("2 of 4 signed.");
  });

  it("shows declined and withdrawn with their word, and wraps after four across", () => {
    const el = draw("A: Ann | 1 May 2026\nB: Bo | declined 2 May 2026\nC: Cy\nD: | withdrawn\nE: Ed | 3 May 2026");
    expect(el.querySelector<HTMLElement>(".selfp-ap-grid")?.style.getPropertyValue("--ap-n")).toBe("4");
    expect(el.querySelector<HTMLElement>(".selfp-ap-grid")?.style.getPropertyValue("--ap-m")).toBe("2");
    expect(el.querySelector(".is-declined .selfp-ap-state")?.textContent).toBe("✕Declined 2 May 2026");
    expect(el.querySelector(".is-withdrawn .selfp-ap-state")?.textContent).toBe("✕Withdrawn");
    expect(el.querySelector(".selfp-ap-sum")?.textContent).toBe("2 of 4 signed, 1 declined, 1 withdrawn.");
  });

  it("counts nothing on a sheet nobody is named on yet: it is a form to sign with a pen", () => {
    expect(draw("Work done by: | Mechanic\nChecked by: | Workshop lead").querySelector(".selfp-ap-sum")).toBeNull();
    expect(draw("Work done by: Ana | Mechanic\nChecked by: | Workshop lead").querySelector(".selfp-ap-sum")?.textContent).toBe("0 of 2 signed.");
  });

  it("sets the sign-offs as the rows of a table when stacked", () => {
    const el = draw(`stacked\n${report}`);
    expect(el.querySelector(".selfp-ap-grid")).toBeNull();
    expect(el.querySelector(".selfp-ap-wrap")?.getAttribute("tabindex")).toBe("0");
    expect(texts(el, "thead th")).toEqual(["Role", "Name", "Signature", "Date"]);
    expect(texts(el, "tbody th")).toEqual(["Prepared by", "Reviewed by", "Approved by", "Approved by"]);
    const rows = Array.from(el.querySelectorAll("tbody tr")).map((tr) => Array.from(tr.querySelectorAll("td")).map((td) => td.textContent));
    expect(rows).toEqual([
      ["Ana RuizFinance lead", "✓signed", "3 March 2026"],
      ["Ben MarshOperations", "✓signed", "5 March 2026"],
      ["Chloe AdeyemiManaging director", "", ""],
      ["Chair of the board", "", ""],
    ]);
  });

  it("leaves text with no roles alone, and every example reads without a problem", () => {
    expect(draw("# Sign-off").classList.contains("selfp-approvals")).toBe(false);
    expect(draw("stacked").classList.contains("selfp-approvals")).toBe(false);
    const meta = JSON.parse(readFileSync("blocks-meta/approvals.json", "utf8")) as { examples: { body: string }[] };
    for (const ex of meta.examples) {
      const a = parseApprovals(ex.body);
      expect(a.problems).toEqual([]);
      expect(a.rows.length).toBe(4);
    }
  });
});
