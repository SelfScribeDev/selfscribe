import { beforeAll, describe, expect, it } from "vitest";
import { init, parse, render_html } from "selfscribe/node";
import { catalog, formatSetting, parseSetting, PLUGIN_NAMES, PLUGIN_TARGETS, readPlugin, settingKey } from "../src/index.js";

beforeAll(async () => {
  await init();
});

/** A document using markdown plus every catalog plugin's rules, and `body`. */
function doc(body: string, names: readonly string[] = PLUGIN_NAMES): string {
  const rules = catalog.filter((p) => names.includes(p.name)).flatMap((p) => p.rules);
  return `~~~ selfscribe\nuse markdown\n${rules.join("\n")}\n~~~\n${body}\n`;
}

function render(text: string, plugins: readonly string[] = PLUGIN_TARGETS) {
  const d = parse(text, { path: "catalog.self", plugins: [...plugins] });
  try {
    return { diagnostics: d.diagnostics.map((x) => `${x.severity} ${x.line}:${x.col} ${x.message}`), html: render_html(d).html };
  } finally {
    d.free();
  }
}

describe("catalog contract (D73)", () => {
  it("has unique, valid names and at least one example each", () => {
    expect(new Set(PLUGIN_NAMES).size).toBe(PLUGIN_NAMES.length);
    for (const p of catalog) {
      expect(p.name).toMatch(/^[a-z][a-z0-9-]*$/);
      expect(p.examples.length, p.name).toBeGreaterThan(0);
      // Selector plugins and engine targets of the Markdown rules add no rules (D92).
      if (!p.claims && p.name !== "footnote") expect(p.rules.length, p.name).toBeGreaterThan(0);
      for (const s of p.settings) expect(s.key).toMatch(/^[a-z][a-z0-9-]*$/);
    }
  });

  it("every plugin's rules parse cleanly next to use markdown, all together", () => {
    expect(render(doc("Hello")).diagnostics).toEqual([]);
  });

  /** What an example's output shows when the plugin has no marker of its own (D84, D90-D92). */
  const SIGN: Record<string, RegExp> = {
    highlight: /<pre><code lang="/,
    progress: /class="self-progress"/,
    glossary: /class="self-term"/,
    numbered: /^(?=[\s\S]*class="self-numbered self-kind-figure")(?=[\s\S]*class="self-ref")/,
    emoji: /🚀/,
    spoiler: /<details><summary>|data-self-plugin="spoiler"/,
  };

  it("every example renders its plugin marker, with only that plugin's rules", () => {
    for (const p of catalog) {
      for (const ex of p.examples) {
        // A plugin draws its own name and the names it is written with (D245: `grid`).
        const targets = [p.name, ...(p.aliases ?? [])];
        const { diagnostics, html } = render(doc(ex.body, [p.name]), targets);
        expect(diagnostics, `${p.name}: ${ex.title}`).toEqual([]);
        const sign = SIGN[p.name];
        if (sign) expect(html, `${p.name}: ${ex.title}`).toMatch(sign);
        else expect(targets.some((t) => html.includes(`data-self-plugin="${t}"`)), `${p.name}: ${ex.title}`).toBe(true);
      }
    }
  });

  it("calc's inline form is marked inline and sits next to the meter's [= … =]", () => {
    const { html } = render(doc("Lunches [calc 4 * £7.50] and progress [= 3 of 8 =]."));
    expect(html).toMatch(/<span[^>]*data-self-plugin="calc"[^>]*>/);
    expect(html).toMatch(/data-self-plugin="calc"[^>]*kind="inline"|kind="inline"[^>]*data-self-plugin="calc"/);
    expect(html).toContain('data-self-plugin="meter"');
  });

  it("a markdown code block with another language stays a code block", () => {
    const { html } = render(doc("```js\nlet chart = 1\n```"));
    expect(html).toContain("<code");
    expect(html).not.toContain("data-self-plugin");
  });

  it("settings round-trip through text", () => {
    const embed = catalog.find((p) => p.name === "embed");
    if (!embed) throw new Error("no embed");
    const allow = embed.settings.find((s) => s.key === "allow");
    if (!allow) throw new Error("no allow");
    expect(parseSetting(allow, formatSetting(allow, ["a.com", "b.org"]))).toEqual(["a.com", "b.org"]);
    expect(parseSetting(allow, formatSetting(allow, []))).toEqual([]);
    const prefs: Record<string, string> = { [settingKey("embed")]: "off", [settingKey("embed", "height")]: "200" };
    const r = readPlugin(embed, (k) => prefs[k] ?? null);
    expect(r.enabled).toBe(false);
    expect(r.settings.height).toBe("200");
    expect(r.settings.allow).toEqual([]);
  });
});
