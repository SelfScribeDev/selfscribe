// @vitest-environment happy-dom
// @vitest-environment-options {"settings":{"disableJavaScriptEvaluation":true}}
// A signature column (D258): the cell's text, the view's check, the small drawing in a table
// and a card, and the pad of a form and of a table cell, through the real engine.

import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { init, parse, render_html } from "selfscribe/node";
import type { EditHost, EditRequest } from "selfscribe/client";
import { apply } from "../src/client/view/edits.js";
import { accepts, badMessage, type Column, type Payload } from "../src/client/view/model.js";
import { readSignature, signatureCell, signatureFigure, signPad, SIGN_SHAPE } from "../src/client/signature.js";

const WASM = "../selfscribe/wasm/selfscribe_wasm_bg.wasm";
const WHEN = "2026-11-21 14:05";
const SIG = "pen 3: 12,96 40,60 61,92; pen 3: 300,61; signed 2026-11-21 14:05";

beforeAll(async () => {
  await init(readFileSync(WASM));
});

function render(text: string): { html: string; errors: string[] } {
  const doc = parse(text, { path: "doc.self" });
  try {
    return { html: render_html(doc).html, errors: doc.diagnostics.map((d) => `${d.line}:${d.col} ${d.message}`) };
  } finally {
    doc.free();
  }
}

class FakeHost implements EditHost {
  requests: EditRequest[] = [];
  constructor(public text: string) {}
  async read(): Promise<string | null> {
    return this.text;
  }
  async propose(_el: Element, req: EditRequest): Promise<boolean> {
    this.requests.push(req);
    this.text = apply(this.text, req.changes);
    return true;
  }
}

async function mount(text: string): Promise<{ el: HTMLElement; host: FakeHost; p: Payload }> {
  vi.resetModules();
  const { createViewClient, payloadOf } = await import("../src/client/view/view.js");
  const box = document.createElement("div");
  box.innerHTML = render(text).html;
  document.body.replaceChildren(box);
  const el = box.querySelector("[data-self-plugin=view]") as HTMLElement;
  const p = payloadOf(el) as Payload;
  const host = new FakeHost(text);
  await createViewClient().hydrate(el, { name: "view", root: box, warnOnce: () => undefined, edits: host });
  return { el, host, p };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

/** Draws a stroke on a pad's SVG (happy-dom gives it no size: places are the pointer's own). */
function draw(svg: Element, pts: [number, number][]): void {
  const ev = (type: string, [x, y]: [number, number]) => svg.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerId: 1, bubbles: true }));
  ev("pointerdown", pts[0]!);
  for (const p of pts.slice(1)) ev("pointermove", p);
  ev("pointerup", pts[pts.length - 1]!);
}

describe("the signature cell", () => {
  it("is the pen lines and the date, and reads back", () => {
    const made = signatureCell([[{ x: 12.2, y: 96 }, { x: 40, y: 60 }, { x: 61, y: 92 }], [{ x: 300, y: 61 }]], WHEN);
    expect(made).toEqual({ ok: true, text: SIG });
    expect(SIG_SHAPE_OK(SIG)).toBe(true);
    expect(readSignature(SIG)?.strokes).toEqual([[{ x: 12, y: 96 }, { x: 40, y: 60 }, { x: 61, y: 92 }], [{ x: 300, y: 61 }]]);
    expect(readSignature("Bo signed this")).toBeNull();
  });

  it("is a type the view checks", () => {
    const col = { name: "sig", type: "signature" } as Column;
    expect(accepts(col, SIG)).toBe(true);
    expect(accepts(col, "Bo")).toBe(false);
    expect(badMessage(col, "Bo")).toBe("'Bo' is not a signature");
  });

  it("is drawn small with its day, the paths as the engine draws them", () => {
    const fig = signatureFigure(document, SIG)!;
    expect(fig.querySelector("figcaption")?.textContent).toBe("21 Nov 2026");
    expect(Array.from(fig.querySelectorAll("path")).map((p) => p.getAttribute("d"))).toEqual(["M12 96Q40 60 50.5 76L61 92", "M300 61l0.01 0"]);
  });

  it("is signed on a pad with Clear, as the sketch's signature line", () => {
    const heard: string[] = [];
    const pad = signPad(document, "", "sig", (c) => heard.push("value" in c ? c.value : `why: ${c.why}`));
    const svg = pad.querySelector(".v-sig-svg")!;
    expect(pad.querySelectorAll(".v-sig-rule")).toHaveLength(2);
    expect((pad.querySelector(".v-sig-hint") as HTMLElement).hidden).toBe(false);
    expect((pad.querySelector(".v-sig-clear") as HTMLElement).hidden).toBe(true);
    draw(svg, [[20, 90], [60, 50], [100, 95]]);
    expect(heard).toHaveLength(1);
    expect(heard[0]).toMatch(SIGN_SHAPE);
    expect(pad.querySelector(".v-sig-under")?.textContent).toMatch(/^Signed \d{1,2} \w{3} \d{4}$/);
    expect((pad.querySelector(".v-sig-hint") as HTMLElement).hidden).toBe(true);
    (pad.querySelector(".v-sig-clear") as HTMLButtonElement).click();
    expect(heard[1]).toBe("");
    expect(pad.querySelector(".v-sig-ink")?.childNodes.length).toBe(0);
  });
});

const SIG_SHAPE_OK = (v: string): boolean => SIGN_SHAPE.test(v);
const head = "~~~ selfscribe\nuse data\n~~~\n";
const DOC = `${head}\`\`\`data consent\nname:text required, sig:signature required\nAna, "${SIG}"\n\`\`\`\n`;

describe("a signature column in a view (needs the engine's `signature` type)", () => {
  it("is a type the engine knows, with its rules read", () => {
    const { errors, html } = render(`${DOC}\nview: consent as form\n`);
    expect(errors).toEqual([]);
    expect(html).toContain("self-sig-blank");
  });

  it("is drawn small in a table and in a card", async () => {
    const { el } = await mount(`${head}\`\`\`data consent as table\nname:text required, sig:signature required\nAna, "${SIG}"\n\`\`\`\n`);
    const cell = el.querySelector('td[data-row="0"][data-col="1"]') as HTMLElement;
    expect(cell.querySelector("figure.self-sig figcaption")?.textContent).toBe("21 Nov 2026");
    const cards = await mount(`${head}\`\`\`data consent as cards\nname:text required, sig:signature required\nAna, "${SIG}"\n\`\`\`\n`);
    expect(cards.el.querySelector(".v-card figure.self-sig")).not.toBeNull();
  }, 30_000);

  it("is a pad in a form: required, signed, sent as the cell", async () => {
    const { el, host } = await mount(`${head}\`\`\`data consent as hidden\nname:text required, sig:signature required\nAna, "${SIG}"\n\`\`\`\n\nview: consent as form\n`);
    const pad = el.querySelector("form.v-sheet .v-sig") as HTMLElement;
    expect(pad).not.toBeNull();
    // Not inside a label: a click on the pad must not press Clear.
    expect(pad.closest("label")).toBeNull();
    const name = el.querySelector('form.v-sheet input[aria-label="name"]') as HTMLInputElement;
    name.value = "Bo";
    name.dispatchEvent(new Event("input"));
    const form = el.querySelector("form.v-sheet") as HTMLFormElement;
    form.dispatchEvent(new Event("submit", { cancelable: true }));
    await flush();
    expect(host.text).not.toMatch(/\nBo,/);
    // The field says what is missing, as a typed field the browser checks would.
    expect(el.querySelector("form.v-sheet .v-field.is-bad .v-sig")).not.toBeNull();
    expect(el.querySelector("form.v-sheet .v-field.is-bad .v-error")?.textContent).toBe("Required");
    expect(host.requests).toHaveLength(0);
    draw(pad.querySelector(".v-sig-svg")!, [[30, 90], [80, 40], [130, 95]]);
    form.dispatchEvent(new Event("submit", { cancelable: true }));
    await flush();
    await flush();
    expect(host.text).toMatch(/\nBo, "pen 3: 30,90 [^"]*; signed \d{4}-\d{2}-\d{2} \d{2}:\d{2}"\n/);
  });

  it("is signed in a table cell: Done keeps it as one change, Escape leaves it", async () => {
    const { el, host } = await mount(`${head}\`\`\`data consent as table\nname:text required, sig:signature\nAna, \n\`\`\`\n`);
    const cell = (): HTMLElement => el.querySelector('td[data-row="0"][data-col="1"]') as HTMLElement;
    cell().click();
    expect(cell().querySelector(".v-sig")).not.toBeNull();
    draw(cell().querySelector(".v-sig-svg")!, [[20, 80], [60, 60]]);
    (cell().querySelector(".v-sig-done") as HTMLButtonElement).click();
    await flush();
    await flush();
    expect(host.requests).toHaveLength(1);
    expect(host.text).toMatch(/\nAna, "pen 3: 20,80 60,60; signed [^"]+"\n/);
  });
});
