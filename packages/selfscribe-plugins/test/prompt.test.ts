// PROMPT.md (the guide for AI assistants that write Selfscribe) teaches by example: every
// complete document in it must read without a single problem, or assistants learn mistakes.
// Plugin names are the catalog's, so a misspelt name after `->` fails here.

import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { init, renderToHtml } from "selfscribe/node";
import { catalog } from "../src/index.js";

const prompt = readFileSync(new URL("../../../PROMPT.md", import.meta.url), "utf8");

/** The four-backtick examples that are whole documents (they start with `~~~ selfscribe`). */
function documents(md: string): string[] {
  const out: string[] = [];
  const re = /^````[a-z]*\n([\s\S]*?)^````$/gm;
  for (let m = re.exec(md); m; m = re.exec(md)) {
    const body = m[1] ?? "";
    if (body.startsWith("~~~ selfscribe")) out.push(body);
  }
  return out;
}

// The app's plugins, and the names a workbook's contents page uses (`doc`, `section`).
const PLUGINS = [...catalog.map((p) => p.name), "doc", "section"];

beforeAll(async () => {
  await init();
});

describe("PROMPT.md examples", () => {
  const docs = documents(prompt);

  it("has whole documents to check", () => {
    expect(docs.length).toBeGreaterThan(0);
  });

  // One-line rules quoted in the text (`line  !! _  -> p.warn`), each checked in a rules block of its own.
  const KINDS = /^(inline|line|block|word)\s+\S/;
  const rules = [...prompt.matchAll(/`([^`\n]+)`/g)].map((m) => m[1] as string).filter((r) => KINDS.test(r) && r.includes("->"));

  it("quotes rules to check", () => {
    expect(rules.length).toBeGreaterThan(0);
  });

  it.each(rules.map((r) => [r] as const))("the rule %s reads without problems", (rule) => {
    const text = ["~~~ selfscribe", "use markdown", rule, "~~~", "text", ""].join("\n");
    const { diagnostics } = renderToHtml(text, { path: "rule.self", plugins: PLUGINS });
    expect(diagnostics.filter((d) => d.severity !== "info").map((d) => d.message)).toEqual([]);
  });

  it.each(docs.map((d, i) => [i + 1, d] as const))("example %i reads without problems", (_i, text) => {
    const { diagnostics } = renderToHtml(text, { path: "example.self", plugins: PLUGINS });
    expect(diagnostics.filter((d) => d.severity !== "info").map((d) => d.message)).toEqual([]);
  });
});
