// @vitest-environment happy-dom
// Encrypted blocks (v1.7, D136): the format, the crypto and the plugin's write-back.

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { execPath } from "node:process";
import { afterEach, describe, expect, it } from "vitest";
import type { EditHost, EditRequest, HydrateContext } from "selfscribe/client";
import {
  decryptSecret,
  decryptWith,
  deriveKey,
  encryptSecret,
  encryptWith,
  formatSecret,
  isSecret,
  parseSecret,
  SecretFormatError,
  SECRET_ITERATIONS,
  WRONG_PASSPHRASE,
  WrongPassphraseError,
} from "../src/client/secret-format.js";
import { forgetAll, heldKeys } from "../src/client/secret-keys.js";
import { createSecretClient, LOCKED_TEXT, markdown } from "../src/client/secret.js";
import { secret } from "../src/index.js";

/** Fast derivations for the tests that are not about the iteration count. */
const FAST = { iterations: 1000 };

/**
 * The known answer: the documented Node snippet (spec 04 §8) opens this block with
 * `harbour lights`. Salt 00..0f, IV a0..ab, 600000 iterations.
 */
const KAT = [
  "selfscribe-secret v1 aes-256-gcm pbkdf2-sha256 600000",
  "salt: AAECAwQFBgcICQoLDA0ODw==",
  "iv: oKGio6Slpqeoqaqr",
  "a09uCTXTWS3rBxFLzoXZulufhWlZ16W7S8YUzjHXp/sPW8uNif1S7LtxieUvVC0l9n+6VHpP03I9",
  "kjl7",
].join("\n");
const KAT_PLAIN = "The ferry leaves at 06:40.\nLocker code: 4729";

const bytes = (n: number, start: number) => Uint8Array.from({ length: n }, (_, i) => start + i);

afterEach(() => {
  forgetAll();
  document.body.innerHTML = "";
});

describe("secret format", () => {
  it("round-trips: written, read back, written the same, opened", async () => {
    const { text } = await encryptSecret("# Codes\n\nGate: 1234 — ünïcode ✓", "correct horse", FAST);
    expect(isSecret(text)).toBe(true);
    expect(text.split("\n")[0]).toBe("selfscribe-secret v1 aes-256-gcm pbkdf2-sha256 1000");
    expect(text.split("\n").every((l) => l.length <= 76)).toBe(true);
    expect(formatSecret(parseSecret(text))).toBe(text);
    // CRLF, indentation and blank lines around it do not matter.
    const messy = `\r\n  ${text.replace(/\n/g, "\r\n  ")}\r\n`;
    expect((await decryptSecret(messy, "correct horse")).plaintext).toBe("# Codes\n\nGate: 1234 — ünïcode ✓");
  });

  it("a wrong passphrase says the one thing", async () => {
    const { text } = await encryptSecret("secret", "right", FAST);
    await expect(decryptSecret(text, "wrong")).rejects.toThrow(WrongPassphraseError);
    await expect(decryptSecret(text, "wrong")).rejects.toThrow(WRONG_PASSPHRASE);
    expect(WRONG_PASSPHRASE).toBe("That passphrase doesn't open it.");
  });

  it("tampered ciphertext fails GCM's check", async () => {
    const { text } = await encryptSecret("pay Ana 10", "pw", FAST);
    const lines = text.split("\n");
    const last = lines[3] ?? "";
    // Flip one base64 character of the ciphertext (not the padding).
    lines[3] = (last[0] === "A" ? "B" : "A") + last.slice(1);
    await expect(decryptSecret(lines.join("\n"), "pw")).rejects.toThrow(WrongPassphraseError);
    // So does a changed IV.
    const block = parseSecret(text);
    block.iv[0] = (block.iv[0] ?? 0) ^ 1;
    const key = await deriveKey("pw", block.salt, block.iterations);
    await expect(decryptWith(key, block)).rejects.toThrow(WRONG_PASSPHRASE);
  });

  it("each save has a new IV, under the same salt and key", async () => {
    const first = await encryptSecret("same text", "pw", FAST);
    const a = await encryptWith(first.key, first.block.salt, first.block.iterations, "same text");
    const b = await encryptWith(first.key, first.block.salt, first.block.iterations, "same text");
    const [pa, pb] = [parseSecret(a), parseSecret(b)];
    expect(pa.iv).not.toEqual(pb.iv);
    expect(pa.salt).toEqual(pb.salt);
    expect(a).not.toBe(b);
    expect(await decryptWith(first.key, pb)).toBe("same text");
    // And new blocks get a new salt.
    const other = await encryptSecret("same text", "pw", FAST);
    expect(other.block.salt).not.toEqual(first.block.salt);
    expect(first.block.salt.length).toBe(16);
    expect(first.block.iv.length).toBe(12);
  });

  it("reads the KDF parameters from the header", async () => {
    const { text } = await encryptSecret("x", "pw", { iterations: 1234 });
    expect(parseSecret(text).iterations).toBe(1234);
    // The same block claiming another count derives another key.
    const lied = text.replace(" 1234\n", " 1235\n");
    expect(parseSecret(lied).iterations).toBe(1235);
    await expect(decryptSecret(lied, "pw")).rejects.toThrow(WrongPassphraseError);
    expect((await decryptSecret(text, "pw")).plaintext).toBe("x");
    // New blocks use 600000 unless told otherwise.
    expect(SECRET_ITERATIONS).toBeGreaterThanOrEqual(600_000);
  });

  it("refuses what it cannot read, saying why", () => {
    const ok = KAT.split("\n");
    const bad = (i: number, line: string) => {
      const l = [...ok];
      l[i] = line;
      return l.join("\n");
    };
    expect(() => parseSecret("hello")).toThrow(SecretFormatError);
    expect(() => parseSecret(bad(0, "selfscribe-secret v2 aes-256-gcm pbkdf2-sha256 600000"))).toThrow(/format v2/);
    expect(() => parseSecret(bad(0, "selfscribe-secret v1 aes-128-cbc pbkdf2-sha256 600000"))).toThrow(/cipher/);
    expect(() => parseSecret(bad(0, "selfscribe-secret v1 aes-256-gcm scrypt 600000"))).toThrow(/key derivation/);
    expect(() => parseSecret(bad(0, "selfscribe-secret v1 aes-256-gcm pbkdf2-sha256 99999999999"))).toThrow(/iteration/);
    expect(() => parseSecret(bad(1, "salt: !!"))).toThrow(/salt/);
    expect(() => parseSecret(bad(2, "iv: AAAA"))).toThrow(/iv/);
    expect(() => parseSecret(ok.slice(0, 3).join("\n"))).toThrow(/encrypted text/);
    // Unknown fields of later v1 writers are read past.
    expect(parseSecret([ok[0], "hint: the ferry", ...ok.slice(1)].join("\n")).iterations).toBe(600000);
  });

  it("known answer: the documented block opens, and encrypting again gives it exactly", async () => {
    expect((await decryptSecret(KAT, "harbour lights")).plaintext).toBe(KAT_PLAIN);
    const again = await encryptSecret(KAT_PLAIN, "harbour lights", { salt: bytes(16, 0), iv: bytes(12, 0xa0) });
    expect(again.text).toBe(KAT);
  }, 20000);

  it("the Node snippet of spec 04 §8 opens the documented block", () => {
    const spec = readFileSync("../../spec/04-targets-plugins.md", "utf8");
    const section = spec.slice(spec.indexOf("## 8. Encrypted blocks"));
    const code = /```js\n([\s\S]*?)\n```\n/.exec(section)?.[1] ?? "";
    expect(code).toContain("pbkdf2Sync");
    // The block the spec shows is the known answer.
    expect(section).toContain(KAT);
    const run = spawnSync(execPath, ["--input-type=module", "-e", code, "harbour lights"], { input: `\`\`\`secret\n${KAT}\n\`\`\`\n`, encoding: "utf8" });
    expect(run.stderr).toBe("");
    expect(run.stdout).toBe(KAT_PLAIN);
    const wrong = spawnSync(execPath, ["--input-type=module", "-e", code, "harbour"], { input: KAT, encoding: "utf8" });
    expect(wrong.status).not.toBe(0);
  }, 20000);

  it("the catalog example opens with its passphrase", async () => {
    const body = secret.examples[0]?.body ?? "";
    const inner = body.replace(/^```secret\n/, "").replace(/\n```$/, "");
    const { plaintext } = await decryptSecret(inner, "harbour lights");
    expect(plaintext).toContain("Wi-Fi");
  }, 20000);
});

// ------------------------------------------------------------------ the plugin

function marked(text: string): HTMLElement {
  const live = document.createElement("div");
  live.className = "ed-preview";
  const el = document.createElement("div");
  el.setAttribute("data-self-plugin", "secret");
  el.textContent = text;
  live.append(el);
  document.body.append(live);
  return el;
}

/** A host holding `doc`; proposals are recorded and applied. */
function fakeEdits(doc: { text: string }, proposals: EditRequest[]): EditHost {
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  return {
    read: async () => doc.text,
    propose: async (_el, req) => {
      proposals.push(req);
      let bytesOf = enc.encode(doc.text);
      for (const c of [...req.changes].sort((a, b) => b.from - a.from)) {
        if (dec.decode(bytesOf.slice(c.from, c.to)) !== c.expect) return false;
        bytesOf = new Uint8Array([...bytesOf.slice(0, c.from), ...enc.encode(c.insert), ...bytesOf.slice(c.to)]);
      }
      doc.text = dec.decode(bytesOf);
      return true;
    },
  };
}

const tick = async (ms = 0) => new Promise((r) => setTimeout(r, ms));
async function until(check: () => boolean, ms = 5000): Promise<void> {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error("timed out");
    await tick(5);
  }
}

describe("secret plugin", () => {
  it("shows locked, refuses a wrong passphrase, opens with the right one inside its shadow root", async () => {
    const { text } = await encryptSecret("## Codes\n\nGate **1234**", "pw", FAST);
    const el = marked(text);
    const ctx: HydrateContext = { name: "secret", root: document, warnOnce: () => undefined };
    await createSecretClient().hydrate(el, ctx);
    expect(el.textContent).toContain(LOCKED_TEXT);
    const input = el.querySelector("input") as HTMLInputElement;
    input.value = "nope";
    (el.querySelector('[data-testid="secret-unlock"]') as HTMLElement).click();
    await until(() => (el.querySelector('[data-testid="secret-error"]')?.textContent ?? "") !== "");
    expect(el.querySelector('[data-testid="secret-error"]')?.textContent).toBe(WRONG_PASSPHRASE);
    input.value = "pw";
    (el.querySelector('[data-testid="secret-unlock"]') as HTMLElement).click();
    const body = el.querySelector(".selfp-secret-body") as HTMLElement;
    await until(() => (body.shadowRoot?.textContent ?? "").includes("1234"));
    expect(body.shadowRoot?.querySelector("h2")?.textContent).toBe("Codes");
    expect(body.shadowRoot?.querySelector("strong")?.textContent).toBe("1234");
    // Nothing that reads the page's DOM meets the plaintext.
    expect(el.textContent).not.toContain("1234");
    expect(el.innerHTML).not.toContain("1234");
    expect((el.cloneNode(true) as HTMLElement).innerHTML).not.toContain("1234");
    // Without an edit host there is no Edit button; Lock forgets the key.
    expect(el.querySelector('[data-testid="secret-edit"]')).toBeNull();
    expect(heldKeys()).toBe(1);
    (el.querySelector('[data-testid="secret-lock"]') as HTMLElement).click();
    expect(heldKeys()).toBe(0);
    expect(body.shadowRoot?.textContent).toBe("");
    expect(el.textContent).toContain(LOCKED_TEXT);
  });

  it("Save writes back only ciphertext, one undo step, and the new text opens", async () => {
    const plain = "The spare key is under the blue pot.";
    const { text } = await encryptSecret(plain, "pw", FAST);
    const doc = { text: `# Notes\n\n\`\`\`secret\n${text}\n\`\`\`\n` };
    const proposals: EditRequest[] = [];
    // As the engine gives it: the body with the line end before the closing fence.
    const el = marked(`${text}\n`);
    const ctx: HydrateContext = { name: "secret", root: document, warnOnce: () => undefined, edits: fakeEdits(doc, proposals) };
    await createSecretClient({ "idle": "5" }).hydrate(el, ctx);
    (el.querySelector("input") as HTMLInputElement).value = "pw";
    (el.querySelector('[data-testid="secret-unlock"]') as HTMLElement).click();
    await until(() => el.querySelector('[data-testid="secret-edit"]') !== null);
    (el.querySelector('[data-testid="secret-edit"]') as HTMLElement).click();
    await until(() => (el.querySelector(".selfp-secret-body") as HTMLElement).shadowRoot?.querySelector("textarea") !== null);
    const area = (el.querySelector(".selfp-secret-body") as HTMLElement).shadowRoot?.querySelector("textarea") as HTMLTextAreaElement;
    expect(area.value).toBe(plain);
    area.value = "Moved: the key is in the shed now.";
    (el.querySelector('[data-testid="secret-save"]') as HTMLElement).click();
    await until(() => proposals.length === 1);
    const req = proposals[0] as EditRequest;
    expect(req.changes).toHaveLength(1);
    const change = req.changes[0];
    // Before and after are both ciphertext: the undo history can hold nothing else.
    expect(change?.expect).toBe(`${text}\n`);
    expect(doc.text).toMatch(/[A-Za-z0-9+/=]\n```\n$/);
    expect(change?.insert).not.toContain("shed");
    expect(change?.insert).not.toContain("blue pot");
    expect(doc.text).not.toContain("shed");
    expect(doc.text).not.toContain("blue pot");
    const after = parseSecret(change?.insert ?? "");
    const before = parseSecret(text);
    expect(after.salt).toEqual(before.salt);
    expect(after.iv).not.toEqual(before.iv);
    expect((await decryptSecret(change?.insert ?? "", "pw")).plaintext).toBe("Moved: the key is in the shed now.");
    await until(() => ((el.querySelector(".selfp-secret-body") as HTMLElement).shadowRoot?.textContent ?? "").includes("shed"));
    expect(el.textContent).not.toContain("shed");
  });

  it("opens again by itself while the key is held and the block is live, never without an edit host", async () => {
    const { text } = await encryptSecret("remembered", "pw", FAST);
    const doc = { text: `\`\`\`secret\n${text}\n\`\`\`` };
    const edits = fakeEdits(doc, []);
    const first = marked(text);
    await createSecretClient().hydrate(first, { name: "secret", root: document, warnOnce: () => undefined, edits });
    (first.querySelector("input") as HTMLInputElement).value = "pw";
    (first.querySelector('[data-testid="secret-unlock"]') as HTMLElement).click();
    await until(() => first.querySelector('[data-testid="secret-lock"]') !== null);
    // The preview draws the block again: it opens without asking.
    const again = marked(text);
    await createSecretClient().hydrate(again, { name: "secret", root: document, warnOnce: () => undefined, edits });
    await until(() => ((again.querySelector(".selfp-secret-body") as HTMLElement).shadowRoot?.textContent ?? "").includes("remembered"));
    // An export (no edit host, a static copy) stays locked.
    const box = document.createElement("div");
    box.setAttribute("data-self-static", "");
    const exported = document.createElement("div");
    exported.setAttribute("data-self-plugin", "secret");
    exported.textContent = text;
    box.append(exported);
    document.body.append(box);
    await createSecretClient().hydrate(exported, { name: "secret", root: document, warnOnce: () => undefined });
    await tick(30);
    expect(exported.textContent).toContain("Locked.");
    expect((exported.querySelector(".selfp-secret-form") as HTMLElement).hidden).toBe(true);
    expect((exported.querySelector(".selfp-secret-body") as HTMLElement).shadowRoot?.textContent).toBe("");
    // The idle lock forgets every key and closes every open block.
    forgetAll();
    expect(first.textContent).toContain(LOCKED_TEXT);
    expect(again.textContent).toContain(LOCKED_TEXT);
    expect((again.querySelector(".selfp-secret-body") as HTMLElement).shadowRoot?.textContent).toBe("");
  });

  it("draws with the host's renderer when there is one", async () => {
    const { text } = await encryptSecret("*hello*", "pw", FAST);
    const el = marked(text);
    const seen: string[] = [];
    const client = createSecretClient({}, { host: { renderText: async (_e, t) => (seen.push(t), { html: "<p class=\"r\">from the rules</p>", css: ".r{color:red}" }) } });
    await client.hydrate(el, { name: "secret", root: document, warnOnce: () => undefined });
    (el.querySelector("input") as HTMLInputElement).value = "pw";
    (el.querySelector('[data-testid="secret-unlock"]') as HTMLElement).click();
    const body = el.querySelector(".selfp-secret-body") as HTMLElement;
    await until(() => body.shadowRoot?.querySelector("p.r") !== null && body.shadowRoot?.querySelector("p.r") !== undefined);
    expect(seen).toEqual(["*hello*"]);
    expect(body.shadowRoot?.querySelector("style")?.textContent).toContain(".r{color:red}");
  });

  it("a block that is not one shows why", async () => {
    const el = marked("selfscribe-secret v9 aes-256-gcm pbkdf2-sha256 1\nsalt: AAAA\niv: AAAA\nAAAA");
    await createSecretClient().hydrate(el, { name: "secret", root: document, warnOnce: () => undefined });
    expect(el.textContent).toContain("format v9");
  });

  it("its Markdown is text, never markup", () => {
    const frag = markdown(document, "# Title\n\n<img src=x onerror=alert(1)> [a](javascript:alert(1)) [b](https://example.com)\n\n- one\n- [x] two");
    const box = document.createElement("div");
    box.append(frag);
    expect(box.querySelector("img")).toBeNull();
    expect(box.querySelectorAll("a")).toHaveLength(1);
    expect(box.querySelector("a")?.getAttribute("href")).toBe("https://example.com");
    expect(box.querySelectorAll("li")).toHaveLength(2);
    expect(box.querySelector("h1")?.textContent).toBe("Title");
  });
});
