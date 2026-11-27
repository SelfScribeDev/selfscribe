/**
 * `secret` (v1.7, D136): a password-protected block inside a plain text file.
 *
 *   ```secret
 *   selfscribe-secret v1 aes-256-gcm pbkdf2-sha256 600000
 *   salt: …
 *   iv: …
 *   …base64…
 *   ```
 *
 * The file stays plain text and the block's text is ciphertext (secret-format.ts). Locked, the
 * block asks for the passphrase. Unlocked, it shows its content, drawn with the document's own
 * rules when the host can (`PluginHost.renderText`), else as Markdown; Edit opens a small editor
 * and Save encrypts again (same salt, a new IV) and replaces the block's text through the host,
 * one undo step whose before and after are both ciphertext.
 *
 * Where the plaintext may live: only in this element's shadow root and in memory. A shadow root
 * is not part of `textContent`, `innerHTML` or `cloneNode`, so the preview's find, the Write
 * view's text mapping, exports and block images, which read the light DOM, never meet it. The
 * key is held in memory only (secret-keys.ts) and forgotten by Lock or after the idle time.
 */

import { hydrate, type ClientPlugin, type EditHost, type HydrateContext } from "selfscribe/client";
import type { PluginHost, PluginSettings } from "../types.js";
import { editsFor, errorCard, h, prepare, s, sourceOf } from "./dom.js";
import { locate } from "./poll.js";
import { decryptWith, deriveKey, encryptWith, keyId, parseSecret, SecretFormatError, WRONG_PASSPHRASE, WrongPassphraseError, type SecretBlock } from "./secret-format.js";
import { forgetKey, onForget, rememberedKey, rememberKey, setIdleMinutes } from "./secret-keys.js";

export const LOCKED_TEXT = "Locked. Enter passphrase to read";

/** Every secret block's own text, kept after drawing replaces it. */
const bodies = new WeakMap<Element, string>();

const utf8 = (t: string) => new TextEncoder().encode(t).length;

/** Lucide's lock and lock-open. */
function lockIcon(doc: Document, open: boolean): SVGElement {
  const svg = s(doc, "svg", { class: "selfp-secret-icon", viewBox: "0 0 24 24", width: 16, height: 16, fill: "none", stroke: "currentColor", "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" });
  svg.appendChild(s(doc, "rect", { x: 3, y: 11, width: 18, height: 11, rx: 2, ry: 2 }));
  svg.appendChild(s(doc, "path", { d: open ? "M7 11V7a5 5 0 0 1 9.9-1" : "M7 11V7a5 5 0 0 1 10 0v4" }));
  return svg;
}

// ------------------------------------------------------------------ Markdown, when the host cannot draw

const SAFE_URL = /^(https?:|mailto:)/i;

/** Inline Markdown as nodes: code, bold, italic, links (http, https and mailto only). */
function inline(doc: Document, text: string): Node[] {
  const out: Node[] = [];
  const re = /`([^`]+)`|\*\*([^*]+)\*\*|__([^_]+)__|\*([^*]+)\*|_([^_]+)_|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let at = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > at) out.push(doc.createTextNode(text.slice(at, m.index)));
    if (m[1] !== undefined) out.push(h(doc, "code", {}, m[1]));
    else if (m[2] !== undefined || m[3] !== undefined) out.push(h(doc, "strong", {}, ...inline(doc, m[2] ?? m[3] ?? "")));
    else if (m[4] !== undefined || m[5] !== undefined) out.push(h(doc, "em", {}, ...inline(doc, m[4] ?? m[5] ?? "")));
    else {
      const url = m[7] ?? "";
      out.push(SAFE_URL.test(url) ? h(doc, "a", { href: url, target: "_blank", rel: "noopener noreferrer" }, m[6] ?? "") : doc.createTextNode(m[6] ?? ""));
    }
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push(doc.createTextNode(text.slice(at)));
  return out;
}

/** A small, safe Markdown: headings, lists, quotes, code fences, rules and paragraphs. Text goes in as text. */
export function markdown(doc: Document, text: string): DocumentFragment {
  const frag = doc.createDocumentFragment();
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  let para: string[] = [];
  let list: HTMLElement | null = null;
  const flush = (): void => {
    if (para.length) frag.appendChild(h(doc, "p", {}, ...inline(doc, para.join(" "))));
    para = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    const fence = /^\s*(```|~~~)/.exec(line);
    if (fence) {
      flush();
      list = null;
      const code: string[] = [];
      for (i++; i < lines.length && !(lines[i] ?? "").trim().startsWith(fence[1] ?? "```"); i++) code.push(lines[i] ?? "");
      frag.appendChild(h(doc, "pre", {}, h(doc, "code", {}, code.join("\n"))));
      continue;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    const bullet = /^\s*[-*+]\s+(.*)$/.exec(line);
    const number = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (line.trim() === "") {
      flush();
      list = null;
    } else if (heading) {
      flush();
      list = null;
      frag.appendChild(h(doc, `h${heading[1]?.length ?? 1}`, {}, ...inline(doc, heading[2] ?? "")));
    } else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      flush();
      list = null;
      frag.appendChild(h(doc, "hr"));
    } else if (bullet || number) {
      flush();
      const tag = bullet ? "ul" : "ol";
      if (!list || list.tagName.toLowerCase() !== tag) frag.appendChild((list = h(doc, tag)));
      const task = /^\[([ xX])\]\s+(.*)$/.exec((bullet ?? number)?.[1] ?? "");
      list.appendChild(task ? h(doc, "li", {}, task[1] === " " ? "☐ " : "☑ ", ...inline(doc, task[2] ?? "")) : h(doc, "li", {}, ...inline(doc, (bullet ?? number)?.[1] ?? "")));
    } else if (/^\s*>/.test(line)) {
      flush();
      list = null;
      frag.appendChild(h(doc, "blockquote", {}, ...inline(doc, line.replace(/^\s*>\s?/, ""))));
    } else {
      list = null;
      para.push(line.trim());
    }
  }
  flush();
  return frag;
}

// ------------------------------------------------------------------ the shadow root's styles

const BODY_CSS = `
:host{display:block;color:inherit;font:inherit;overflow-wrap:anywhere}
*{box-sizing:border-box}
.selfp-secret-doc>:first-child{margin-top:0}
.selfp-secret-doc>:last-child{margin-bottom:0}
p,ul,ol,table,blockquote,pre,details{margin:0 0 .7em}
h1,h2,h3,h4,h5,h6{color:var(--doc-heading,inherit);margin:.9em 0 .4em;line-height:1.25}
h1{font-size:1.5em}h2{font-size:1.3em}h3{font-size:1.12em}h4,h5,h6{font-size:1em}
a{color:var(--doc-link,var(--ed-accent,LinkText))}
code,pre,kbd,samp{font-family:var(--font-mono,var(--doc-font-mono,ui-monospace,monospace));font-size:.9em}
code{background:var(--doc-code-bg,color-mix(in srgb,currentColor 8%,transparent));padding:.08em .3em;border-radius:4px}
pre{background:var(--doc-code-bg,color-mix(in srgb,currentColor 8%,transparent));padding:.6em .8em;border-radius:6px;overflow:auto}
pre code{background:none;padding:0}
blockquote{border-left:3px solid var(--doc-quote-bar,var(--doc-border,currentColor));padding-left:.8em;color:var(--doc-muted,inherit)}
table{border-collapse:collapse}td,th{border:1px solid var(--doc-border,color-mix(in srgb,currentColor 20%,transparent));padding:.2em .6em}
hr{border:none;border-top:1px solid var(--doc-border,color-mix(in srgb,currentColor 20%,transparent));margin:.8em 0}
ul,ol{padding-left:1.4em}
img{max-width:100%}
mark{background:var(--doc-mark-bg,Mark);color:inherit}
.selfp-secret-editor{display:block;width:100%;min-height:9em;resize:vertical;padding:.6em .7em;border:1px solid var(--doc-border,color-mix(in srgb,currentColor 25%,transparent));border-radius:6px;background:var(--doc-bg,Canvas);color:inherit;font:.92em/1.5 var(--font-mono,var(--doc-font-mono,ui-monospace,monospace))}
.selfp-secret-editor:focus-visible{outline:2px solid var(--ed-accent,Highlight);outline-offset:1px}
`;

// ------------------------------------------------------------------ the plugin

export interface SecretOptions {
  host?: PluginHost;
}

export function createSecretClient(settings: PluginSettings = {}, options: SecretOptions = {}): ClientPlugin {
  setIdleMinutes(Number(settings["idle"] ?? 5));
  return {
    name: "secret",
    hydrate(element, ctx: HydrateContext) {
      const doc = prepare(element, "secret");
      const src = bodies.get(element) ?? sourceOf(element);
      bodies.set(element, src);
      element.setAttribute("contenteditable", "false");
      element.setAttribute("data-self-interactive", "");
      let block: SecretBlock;
      try {
        block = parseSecret(src);
      } catch (e) {
        element.replaceChildren(errorCard(doc, "Encrypted block", e instanceof SecretFormatError ? e.message : "This block cannot be read.", src));
        return;
      }
      let body = src;
      const edits: EditHost | undefined = editsFor(element, ctx);
      // An export or a picture of the block: no passphrase box, just the lock.
      const still = element.closest("[data-self-static]") !== null;
      const id = keyId(block);

      const root = h(doc, "figure", { class: "selfp-secret-root", "data-state": "locked" });
      const head = h(doc, "div", { class: "selfp-secret-head" });
      const status = h(doc, "span", { class: "selfp-secret-status", role: "status" });
      const tools = h(doc, "span", { class: "selfp-secret-tools" });
      head.append(lockIcon(doc, false), status, tools);
      const form = h(doc, "div", { class: "selfp-secret-form" });
      const input = h(doc, "input", { type: "password", class: "selfp-secret-pass", "aria-label": "Passphrase", placeholder: "Passphrase", autocomplete: "off", spellcheck: "false", "data-testid": "secret-passphrase" }) as HTMLInputElement;
      const unlockBtn = h(doc, "button", { type: "button", class: "selfp-secret-btn selfp-secret-primary", "data-testid": "secret-unlock" }, "Unlock");
      form.append(input, unlockBtn);
      const error = h(doc, "p", { class: "selfp-secret-error", role: "alert", "data-testid": "secret-error" });
      // The plaintext lives only inside this shadow root.
      const shown = h(doc, "div", { class: "selfp-secret-body" });
      const shadow = shown.attachShadow({ mode: "open" });
      root.append(head, form, error, shown);
      element.replaceChildren(root);

      let key: CryptoKey | null = null;
      let plaintext: string | null = null;
      /** Bumped by every lock, so a render or save that finishes late does not show anything. */
      let gen = 0;
      let unwatch: (() => void) | null = null;

      const button = (label: string, testid: string, run: () => void, primary = false): HTMLElement => {
        const b = h(doc, "button", { type: "button", class: `selfp-secret-btn${primary ? " selfp-secret-primary" : ""}`, "data-testid": testid }, label);
        b.addEventListener("click", run);
        return b;
      };

      const setIcon = (open: boolean): void => {
        head.firstChild?.replaceWith(lockIcon(doc, open));
      };

      const lockView = (): void => {
        gen++;
        key = null;
        plaintext = null;
        unwatch?.();
        unwatch = null;
        shadow.replaceChildren();
        tools.replaceChildren();
        error.textContent = "";
        root.setAttribute("data-state", "locked");
        setIcon(false);
        if (still) {
          status.textContent = "Locked.";
          form.hidden = true;
          return;
        }
        status.textContent = LOCKED_TEXT;
        form.hidden = false;
        input.value = "";
        input.disabled = false;
        unlockBtn.removeAttribute("disabled");
      };

      /** Draws the plaintext: the host's rendering with the document's rules, else Markdown. */
      const draw = async (): Promise<void> => {
        const mine = gen;
        const text = plaintext ?? "";
        const box = h(doc, "div", { class: "selfp-secret-doc self-doc" });
        const style = doc.createElement("style");
        style.textContent = BODY_CSS;
        const rendered = options.host?.renderText ? await options.host.renderText(element, text).catch(() => null) : null;
        if (mine !== gen) return;
        if (rendered) {
          style.textContent = BODY_CSS + rendered.css;
          // The engine's own output, the same HTML the preview shows for any block.
          box.innerHTML = rendered.html;
        } else box.appendChild(markdown(doc, text));
        shadow.replaceChildren(style, box);
        // Plugins inside run read-only: they must not write their text into the document.
        if (rendered && box.querySelector("[data-self-plugin]")) await hydrate(box, { onError: () => undefined }).catch(() => undefined);
      };

      const openView = async (): Promise<void> => {
        root.setAttribute("data-state", "unlocked");
        setIcon(true);
        form.hidden = true;
        error.textContent = "";
        status.textContent = "Unlocked";
        const lock = button("Lock", "secret-lock", () => {
          forgetKey(id);
          lockView();
          input.focus();
        });
        tools.replaceChildren(...(edits && !still ? [button("Edit", "secret-edit", () => void editView())] : []), lock);
        unwatch ??= onForget(id, lockView);
        await draw();
      };

      const editView = async (): Promise<void> => {
        if (!edits || key === null || plaintext === null) return;
        const mine = gen;
        root.setAttribute("data-state", "editing");
        status.textContent = "Editing";
        const area = h(doc, "textarea", { class: "selfp-secret-editor", "aria-label": "Text of the encrypted block", spellcheck: "false", autocomplete: "off", autocorrect: "off", autocapitalize: "off", "data-testid": "secret-editor" }) as HTMLTextAreaElement;
        area.value = plaintext;
        const style = doc.createElement("style");
        style.textContent = BODY_CSS;
        shadow.replaceChildren(style, area);
        const save = async (): Promise<void> => {
          if (mine !== gen || key === null) return;
          // The engine's body ends with the line end before the closing fence: keep it.
          const next = (await encryptWith(key, block.salt, block.iterations, area.value)) + (/\r?\n$/.exec(body)?.[0] ?? "");
          if (mine !== gen) return;
          const ok = await propose(edits, element, body, next, ctx?.root);
          if (mine !== gen) return;
          if (!ok) {
            error.textContent = "The text changed since this block was drawn; try again.";
            return;
          }
          body = next;
          bodies.set(element, body);
          block = parseSecret(next);
          plaintext = area.value;
          await openView();
          (tools.querySelector('[data-testid="secret-edit"]') as HTMLElement | null)?.focus();
        };
        const cancel = (): void => {
          void openView().then(() => (tools.querySelector('[data-testid="secret-edit"]') as HTMLElement | null)?.focus());
        };
        area.addEventListener("keydown", (e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            cancel();
          } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            void save();
          }
        });
        tools.replaceChildren(button("Save", "secret-save", () => void save(), true), button("Cancel", "secret-cancel", cancel));
        area.focus();
      };

      const unlock = async (): Promise<void> => {
        const pass = input.value;
        if (pass === "") {
          input.focus();
          return;
        }
        const mine = gen;
        input.value = "";
        input.disabled = true;
        unlockBtn.setAttribute("disabled", "");
        error.textContent = "";
        status.textContent = "Unlocking…";
        try {
          const k = await deriveKey(pass, block.salt, block.iterations);
          const text = await decryptWith(k, block);
          if (mine !== gen) return;
          key = k;
          plaintext = text;
          rememberKey(id, k, doc);
          await openView();
          (tools.querySelector("button") as HTMLElement | null)?.focus();
        } catch (e) {
          if (mine !== gen) return;
          lockView();
          error.textContent = e instanceof WrongPassphraseError ? WRONG_PASSPHRASE : e instanceof Error ? e.message : WRONG_PASSPHRASE;
          input.focus();
        }
      };
      unlockBtn.addEventListener("click", () => void unlock());
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          void unlock();
        }
      });

      lockView();

      // Open again without asking when this key is remembered and the block is in the live
      // document (the preview drew it again after an edit). Never in an export or a gallery.
      const known = rememberedKey(id);
      if (known && edits && !still) {
        void (async () => {
          const mine = gen;
          if ((await edits.read(element, null)) === null || mine !== gen) return;
          try {
            const text = await decryptWith(known, block);
            if (mine !== gen) return;
            key = known;
            plaintext = text;
            await openView();
          } catch {
            // Not this key after all (the block was replaced): stay locked.
          }
        })();
      }
      return () => {
        gen++;
        unwatch?.();
        shadow.replaceChildren();
      };
    },
  };
}

/** Replaces the block's text through the host: one undo step, ciphertext before and after. */
async function propose(edits: EditHost, element: Element, src: string, next: string, root?: ParentNode): Promise<boolean> {
  const text = await edits.read(element, null);
  if (text === null) return false;
  const scope = root ?? element.ownerDocument;
  const twins = Array.from(scope.querySelectorAll('[data-self-plugin="secret"]')).filter((e) => (bodies.get(e) ?? e.textContent) === src);
  const block = locate(text, src, Math.max(0, twins.indexOf(element)));
  if (!block) return false;
  const old = text.slice(block.from, block.to);
  const insert = old.includes("\r\n") ? next.replace(/\r?\n/g, "\r\n") : next;
  // The engine gives the body without its last line end; keep whatever the file had.
  const from = utf8(text.slice(0, block.from));
  const to = utf8(text.slice(0, block.to));
  return edits.propose(element, { file: null, within: [from, to], changes: [{ from, to, insert, expect: old }], label: "Save encrypted block" });
}
