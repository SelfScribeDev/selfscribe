/**
 * `embed` (D74): a web page in a sandboxed frame. Only `https:` URLs; anything else stays
 * text. Nothing is fetched until the user clicks "Load", unless the site is in the
 * `allow` setting (exact host names). Known sites are rewritten to their embed form.
 * The frame runs with its own origin, never ours, and cannot navigate the page.
 */

import type { ClientPlugin } from "selfscribe/client";
import type { PluginHost } from "../types.js";
import { h, icon, prepare, sourceOf } from "./dom.js";

export const EMBED_SANDBOX = "allow-scripts allow-same-origin allow-popups allow-presentation";

export interface EmbedTarget {
  /** The URL as written. */
  url: string;
  /** The URL the frame loads. */
  src: string;
  /** Host name of the written URL. */
  host: string;
  /** Host name of the frame URL. */
  frameHost: string;
  provider: string;
  /** Aspect ratio for video players (`16 / 9`); otherwise the height setting applies. */
  ratio?: string;
}

function parseHttps(text: string): URL | null {
  if (!/^https:\/\//i.test(text) || /\s/.test(text)) return null;
  try {
    const u = new URL(text);
    return u.protocol === "https:" && u.hostname !== "" && u.username === "" && u.password === "" ? u : null;
  } catch {
    return null;
  }
}

const YT_ID = /^[A-Za-z0-9_-]{6,20}$/;

/** YouTube `t=` (`90`, `1m30s`) in seconds. */
function seconds(t: string | null): number | null {
  if (!t) return null;
  if (/^\d+$/.test(t)) return Number(t);
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(t);
  if (!m || t === "") return null;
  return Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
}

/** The frame target of an embed line, or `null` when it is not an https URL. */
export function embedTarget(text: string): EmbedTarget | null {
  const u = parseHttps(text.trim());
  if (!u) return null;
  const host = u.hostname.toLowerCase();
  const bare = host.replace(/^(www\.|m\.)/, "");
  const make = (src: string, provider: string, ratio?: string): EmbedTarget => {
    const frameHost = new URL(src).hostname.toLowerCase();
    return { url: u.href, src, host, frameHost, provider, ratio };
  };

  if (bare === "youtube.com" || bare === "youtu.be" || bare === "youtube-nocookie.com" || bare === "music.youtube.com") {
    let id: string | null = null;
    if (bare === "youtu.be") id = u.pathname.slice(1).split("/")[0] ?? null;
    else if (u.pathname === "/watch") id = u.searchParams.get("v");
    else {
      const m = /^\/(?:embed|shorts|live|v)\/([^/?#]+)/.exec(u.pathname);
      id = m?.[1] ?? null;
    }
    if (id && YT_ID.test(id)) {
      const start = seconds(u.searchParams.get("t") ?? u.searchParams.get("start"));
      const q = start ? `?start=${start}` : "";
      return make(`https://www.youtube-nocookie.com/embed/${id}${q}`, "YouTube", "16 / 9");
    }
  }
  if (bare === "vimeo.com" || bare === "player.vimeo.com") {
    const m = /^\/(?:video\/)?(\d{5,12})(?:\/([0-9a-f]{6,20}))?/.exec(u.pathname);
    if (m) return make(`https://player.vimeo.com/video/${m[1]}${m[2] ? `?h=${m[2]}` : ""}`, "Vimeo", "16 / 9");
  }
  if (bare === "openstreetmap.org") {
    if (u.pathname.startsWith("/export/embed.html")) return make(u.href, "OpenStreetMap");
    const m = /map=(\d{1,2})\/(-?[\d.]+)\/(-?[\d.]+)/.exec(u.hash);
    if (m) {
      const zoom = Math.min(19, Math.max(1, Number(m[1])));
      const lat = Number(m[2]);
      const lon = Number(m[3]);
      // A box around the centre, about a 600×400 px view at this zoom.
      const dLon = (360 / 2 ** zoom) * (600 / 256) * 0.5;
      const dLat = dLon * Math.cos((lat * Math.PI) / 180) * (400 / 600);
      const f = (n: number) => n.toFixed(5);
      const bbox = [f(lon - dLon), f(lat - dLat), f(lon + dLon), f(lat + dLat)].join("%2C");
      return make(
        `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${f(lat)}%2C${f(lon)}`,
        "OpenStreetMap",
      );
    }
  }
  if (bare === "codepen.io") {
    const m = /^\/((?:team\/)?[^/]+)\/(?:pen|full|details|embed)\/([^/?#]+)/.exec(u.pathname);
    if (m) return make(`https://codepen.io/${m[1]}/embed/${m[2]}?default-tab=result`, "CodePen");
  }
  if (bare === "figma.com") {
    if (/^\/(file|design|proto|board)\//.test(u.pathname)) {
      return make(`https://www.figma.com/embed?embed_host=selfscribe&url=${encodeURIComponent(u.href)}`, "Figma");
    }
  }
  if (bare === "loom.com") {
    const m = /^\/(?:share|embed)\/([0-9a-f]{16,40})/.exec(u.pathname);
    if (m) return make(`https://www.loom.com/embed/${m[1]}`, "Loom", "16 / 9");
  }
  return make(u.href, host.replace(/^www\./, ""));
}

/** Whether `target` loads without a click: its written or frame host is in `allow`. */
export function isAllowed(target: EmbedTarget, allow: readonly string[]): boolean {
  const list = allow.map((a) => a.trim().toLowerCase()).filter(Boolean);
  return list.includes(target.host) || list.includes(target.frameHost);
}

function frame(doc: Document, target: EmbedTarget, height: number): HTMLElement {
  const iframe = h(doc, "iframe", {
    class: "selfp-embed-frame",
    src: target.src,
    sandbox: EMBED_SANDBOX,
    referrerpolicy: "no-referrer",
    loading: "lazy",
    title: `${target.provider}: ${target.url}`,
    allowfullscreen: true,
  });
  if (target.ratio) iframe.style.aspectRatio = target.ratio;
  else iframe.style.height = `${height}px`;
  return iframe;
}

function openLink(doc: Document, url: string): HTMLElement {
  return h(doc, "a", { class: "selfp-embed-open", href: url, rel: "noopener noreferrer", title: "Open in the browser" }, icon(doc, "external"), "Open");
}

export function createEmbedClient(settings: { allow?: unknown; height?: unknown }, host: PluginHost): ClientPlugin {
  const allow = Array.isArray(settings.allow) ? settings.allow.map(String) : [];
  const height = Math.max(120, Math.min(1600, Number(settings.height) || 360));
  return {
    name: "embed",
    hydrate(element) {
      const doc = prepare(element, "embed");
      const text = sourceOf(element).trim();
      const target = embedTarget(text);
      if (!target) {
        // Not an https URL: it stays text (D74).
        element.classList.add("selfp-embed-text");
        element.replaceChildren(doc.createTextNode(text));
        return;
      }
      const figure = h(doc, "figure", { class: "selfp-figure selfp-embed-figure", "data-provider": target.provider });
      const load = () => {
        figure.replaceChildren(
          frame(doc, target, height),
          h(
            doc,
            "figcaption",
            { class: "selfp-embed-bar" },
            h(doc, "span", { class: "selfp-embed-site" }, target.provider),
            h(doc, "span", { class: "selfp-embed-url" }, target.url),
            openLink(doc, target.url),
          ),
        );
        figure.classList.add("selfp-embed-loaded");
      };
      if (isAllowed(target, allow)) {
        load();
        element.replaceChildren(figure);
        return;
      }
      const button = h(doc, "button", { type: "button", class: "selfp-button selfp-button-primary" }, icon(doc, "play"), "Load");
      button.addEventListener("click", async (e) => {
        e.stopPropagation();
        button.setAttribute("disabled", "");
        let ok = true;
        try {
          if (host.confirmEmbed) ok = await host.confirmEmbed(target.url, target.host);
        } catch {
          ok = false;
        }
        button.removeAttribute("disabled");
        if (ok) load();
      });
      const badge = h(doc, "div", { class: "selfp-embed-badge", "aria-hidden": "true" }, icon(doc, target.ratio ? "play" : "globe"));
      if (target.ratio) {
        // The big play badge of a video is a second (mouse) target for the Load button.
        badge.addEventListener("click", (e) => {
          e.stopPropagation();
          button.click();
        });
      }
      const placeholder = h(
        doc,
        "div",
        { class: "selfp-embed-card" },
        badge,
        h(
          doc,
          "div",
          { class: "selfp-embed-text-col" },
          h(doc, "div", { class: "selfp-embed-site" }, target.provider),
          h(doc, "div", { class: "selfp-embed-url" }, target.url),
          h(doc, "div", { class: "selfp-embed-note" }, `Nothing is loaded from ${target.frameHost} until you click Load.`),
        ),
        h(doc, "div", { class: "selfp-embed-actions" }, button, openLink(doc, target.url)),
      );
      if (target.ratio) placeholder.classList.add("selfp-embed-video");
      figure.appendChild(placeholder);
      element.replaceChildren(figure);
    },
  };
}
