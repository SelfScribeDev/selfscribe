// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { FIELDS_ATTR, fillFields, fillText, setFields } from "../src/client/fields.js";
import { BLOCKS } from "../src/blocks.js";

describe("a document's values inside a block", () => {
  it("fills the names it knows, whatever their case, and leaves the rest", () => {
    expect(fillText("Model: {{ Name }} · {{serial}} · {{nope}}", { name: "Harbour 2", serial: "HT-01" })).toBe("Model: Harbour 2 · HT-01 · {{nope}}");
    expect(fillText("no fields here", { name: "x" })).toBe("no fields here");
    expect(fillText("{{toString}} {{constructor}}", {})).toBe("{{toString}} {{constructor}}");
  });

  it("keeps a value on one line, so it cannot start a line of the block's notation", () => {
    expect(fillText("Note: {{note}}", { note: "first\n> second" })).toBe("Note: first > second");
  });

  it("says the values on an element, the last of a name winning, and takes them away when there are none", () => {
    const root = document.createElement("div");
    setFields(root, [["Name", "one"], ["name", "two"]]);
    expect(JSON.parse(root.getAttribute(FIELDS_ATTR) ?? "{}")).toEqual({ name: "two" });
    setFields(root, []);
    expect(root.hasAttribute(FIELDS_ATTR)).toBe(false);
  });

  it("fills a block's text from the element around it, as text and never as markup", () => {
    const root = document.createElement("div");
    root.innerHTML = '<pre data-self-plugin="fill">Model: {{name}}\nSerial no.:</pre>';
    setFields(root, [["name", "<b>Harbour</b>"]]);
    const pre = root.querySelector("pre") as HTMLElement;
    fillFields(pre);
    expect(pre.textContent).toBe("Model: <b>Harbour</b>\nSerial no.:");
    expect(pre.querySelector("b")).toBeNull();
  });

  it("is in place before a concept block draws", async () => {
    const root = document.createElement("div");
    root.innerHTML = '<pre data-self-plugin="fill">Model: {{name}}\nSerial no.:</pre>';
    document.body.appendChild(root);
    setFields(root, [["name", "Harbour 2"]]);
    const fill = BLOCKS.find((b) => b.name === "fill");
    const client = await fill?.load();
    await client?.hydrate(root.querySelector("pre") as HTMLElement, { name: "fill", root, warnOnce: () => undefined });
    expect(root.textContent).toContain("Harbour 2");
    expect(root.textContent).not.toContain("{{name}}");
    root.remove();
  });
});
