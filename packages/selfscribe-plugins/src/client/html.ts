/**
 * `html` (D74): an HTML fragment rendered in `<iframe sandbox="allow-scripts">` (a unique
 * opaque origin: no access to the page, its storage or its cookies). The `srcdoc` starts
 * with a Content Security Policy that forbids every fetch; its only script is the host's
 * measuring script (allowed by a per-render nonce), which reports the height. Document
 * scripts and `on*` handlers run only with `set plugin-html-scripts on`, and even then with
 * no network and the opaque origin.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, isDark, onThemeChange, prepare, sourceOf, token } from "./dom.js";
import { toBase64Url } from "./text.js";

export const HTML_SANDBOX = "allow-scripts";

/**
 * The measuring script. Constant text, so a host whose own CSP is inherited by `srcdoc`
 * frames (the desktop app) can allow it by hash (`apps/desktop/src-tauri/tauri.conf.json`,
 * checked by a test).
 */
export const MEASURE_SCRIPT =
  "(function(){var p=function(){var b=document.body;if(!b)return;var r=b.getBoundingClientRect();" +
  "parent.postMessage({selfHtmlHeight:Math.ceil(r.bottom+window.scrollY+parseFloat(getComputedStyle(b).marginBottom||'0'))},'*')};" +
  "addEventListener('load',p);addEventListener('DOMContentLoaded',function(){p();if(window.ResizeObserver){new ResizeObserver(p).observe(document.body)}})})()";

/** A random nonce (base64url, 128 bits). */
export function nonce(): string {
  const bytes = new Uint8Array(16);
  const c = globalThis.crypto;
  if (c?.getRandomValues) c.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  return toBase64Url(bytes);
}

export function csp(n: string, scripts: boolean): string {
  // With a nonce present 'unsafe-inline' would be ignored, so allowing document scripts
  // drops the nonce instead.
  const script = scripts ? "'unsafe-inline'" : `'nonce-${n}'`;
  return `default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; script-src ${script}`;
}

// Not highlight/core's escapeHtml: this one leaves `>` as it is (the srcdoc stays byte for byte).
const escAttr = (v: string) => v.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

export interface SrcdocOptions {
  nonce: string;
  scripts: boolean;
  /** Colours and font of the surrounding page, so the fragment fits in. */
  color: string;
  font: string;
  dark: boolean;
  /** The page's background under the frame (a dark frame is otherwise painted opaque black). */
  background?: string;
}

/** The frame document for `fragment`. */
export function srcdoc(fragment: string, o: SrcdocOptions): string {
  const base =
    `:root{color-scheme:${o.dark ? "dark" : "light"}}` +
    `html{background:${o.background ?? "transparent"}}html,body{margin:0}body{background:transparent}` +
    `body{padding:1px 2px;color:${o.color};font:15px/1.55 ${o.font};overflow-wrap:anywhere}` +
    `img,svg,video{max-width:100%;height:auto}`;
  return (
    `<!doctype html><html><head><meta charset="utf-8">` +
    `<meta http-equiv="Content-Security-Policy" content="${escAttr(csp(o.nonce, o.scripts))}">` +
    `<meta name="referrer" content="no-referrer">` +
    `<style>${base}</style>` +
    `<script nonce="${escAttr(o.nonce)}">${MEASURE_SCRIPT}</script>` +
    `</head><body>${fragment}</body></html>`
  );
}

interface Frame {
  frame: HTMLIFrameElement;
  host: Element;
  fragment: string;
  scripts: boolean;
  look: string;
}
const frames = new Set<Frame>();
const listening = new WeakSet<Window>();

function listen(win: Window, doc: Document): void {
  if (listening.has(win)) return;
  listening.add(win);
  win.addEventListener("message", (e: MessageEvent) => {
    const data = e.data as { selfHtmlHeight?: unknown } | null;
    if (!data || typeof data !== "object" || typeof data.selfHtmlHeight !== "number") return;
    for (const f of frames) {
      if (f.frame.contentWindow !== e.source) continue;
      const hgt = Math.max(24, Math.min(4000, Math.ceil(data.selfHtmlHeight)));
      f.frame.style.height = `${hgt}px`;
      f.frame.classList.add("selfp-html-sized");
    }
  });
  // The frame cannot see the page's theme: rebuild it when the colours change.
  onThemeChange(doc, () => {
    for (const f of [...frames]) {
      if (!f.frame.isConnected) {
        frames.delete(f);
        continue;
      }
      if (lookOf(f.host).key !== f.look) paint(f);
    }
  });
}

function lookOf(el: Element): { key: string; color: string; font: string; dark: boolean; background: string } {
  const color = token(el, "--doc-fg", "") || getComputedColor(el) || "inherit";
  const font = token(el, "--font-prose", "") || "system-ui, sans-serif";
  const background = token(el, "--doc-bg", "") || "transparent";
  const dark = isDark(el);
  return { key: `${color}|${font}|${dark}|${background}`, color, font, dark, background };
}

function paint(f: Frame): void {
  const look = lookOf(f.host);
  f.look = look.key;
  // The embedding element's colour scheme must match the frame's, or the browser paints an
  // opaque backdrop behind the transparent frame.
  f.frame.style.colorScheme = look.dark ? "dark" : "light";
  f.frame.setAttribute("srcdoc", srcdoc(f.fragment, { nonce: nonce(), scripts: f.scripts, color: look.color, font: look.font, dark: look.dark, background: look.background }));
}

export function createHtmlClient(settings: { scripts?: unknown }): ClientPlugin {
  const scripts = settings.scripts === true;
  return {
    name: "html",
    hydrate(element) {
      const doc = prepare(element, "html");
      const fragment = cleanFragment(doc, sourceOf(element));
      const iframe = h(doc, "iframe", {
        class: "selfp-html-frame",
        sandbox: HTML_SANDBOX,
        referrerpolicy: "no-referrer",
        title: "Live HTML (sandboxed)",
      }) as HTMLIFrameElement;
      for (const old of frames) if (!old.frame.isConnected && !old.host.isConnected) frames.delete(old);
      const f: Frame = { frame: iframe, host: element, fragment, scripts, look: "" };
      paint(f);
      const view = doc.defaultView;
      if (view) listen(view, doc);
      frames.add(f);
      const badge = h(
        doc,
        "span",
        { class: "selfp-html-badge", title: scripts ? "Scripts allowed; isolated, no network" : "Isolated: no scripts, no network" },
        scripts ? "HTML · scripts" : "HTML",
      );
      element.replaceChildren(h(doc, "figure", { class: "selfp-figure selfp-html-figure" }, iframe, badge));
    },
  };
}

/**
 * Removes what could override the frame's policy or navigate it by itself: `<meta>`
 * (`refresh`, another CSP) and `<base>`. Parsed inertly in a `<template>`; nothing runs.
 */
export function cleanFragment(doc: Document, fragment: string): string {
  const t = doc.createElement("template");
  t.innerHTML = fragment;
  for (const el of Array.from(t.content.querySelectorAll("meta, base"))) el.remove();
  return t.innerHTML;
}

function getComputedColor(el: Element): string {
  try {
    return el.ownerDocument.defaultView?.getComputedStyle(el).color ?? "";
  } catch {
    return "";
  }
}
