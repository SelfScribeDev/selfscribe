/**
 * `media`: audio and video players (D85, D92). `media: PATH | caption` (or `audio:` /
 * `video:`) plays a file of the project the document is in, read through the host
 * (`PluginHost.resolveMedia`, a `blob:` URL: nothing is fetched), or an `https:` URL with
 * `preload="none"`, so nothing loads before the reader presses play. Other URLs are shown as
 * text.
 */

import type { ClientPlugin } from "selfscribe/client";
import type { PluginHost } from "../types.js";
import { card, h, prepare, sourceOf } from "./dom.js";

export const AUDIO = /\.(mp3|wav|ogg|oga|m4a|aac|flac|opus)$/i;
export const VIDEO = /\.(mp4|m4v|webm|ogv|mov)$/i;

export interface MediaSpec {
  path: string;
  caption: string;
  kind: "audio" | "video" | null;
}

/** `PATH | caption` (or `PATH "caption"`), the kind from the rule or the extension. */
export function parseMedia(text: string, kind: string | null): MediaSpec {
  const t = text.trim();
  let path = t;
  let caption = "";
  const bar = t.indexOf(" | ");
  const quoted = /^(\S+)\s+"([^"]*)"$/.exec(t);
  if (bar >= 0) {
    path = t.slice(0, bar).trim();
    caption = t.slice(bar + 3).trim();
  } else if (quoted) {
    path = quoted[1] ?? "";
    caption = quoted[2] ?? "";
  }
  const bare = path.replace(/[?#].*$/, "");
  const k = kind === "audio" || kind === "video" ? kind : AUDIO.test(bare) ? "audio" : VIDEO.test(bare) ? "video" : null;
  return { path, caption, kind: k };
}

function isRemote(path: string): boolean {
  return /^[a-z][a-z0-9+.-]*:/i.test(path) || path.startsWith("//");
}

export function createMediaClient(host: PluginHost = {}): ClientPlugin {
  return {
    name: "media",
    async hydrate(element) {
      const doc = prepare(element, "media");
      const spec = parseMedia(sourceOf(element), element.getAttribute("kind"));
      const kind = spec.kind ?? "video";
      let src: string | null = null;
      let why = "";
      if (isRemote(spec.path)) {
        if (/^https:\/\//i.test(spec.path)) src = spec.path;
        else why = "Only https: links and files in the project can play.";
      } else if (host.resolveMedia) {
        src = await host.resolveMedia(element, spec.path);
        if (!src) why = `${spec.path} is not in this project.`;
      } else {
        why = "Open the document from a folder or a workbook to play its files.";
      }
      if (!src) {
        element.replaceChildren(card(doc, { tone: "info", icon: "play", title: spec.caption || spec.path, message: why }));
        return;
      }
      const player = h(doc, kind, {
        class: `selfp-media-${kind}`,
        controls: true,
        preload: isRemote(spec.path) ? "none" : "metadata",
        src,
        "aria-label": spec.caption || spec.path,
        playsinline: kind === "video" ? true : undefined,
      });
      const fig = h(doc, "figure", { class: `selfp-media-figure selfp-media-is-${kind}` }, player);
      fig.appendChild(h(doc, "figcaption", { class: "selfp-media-caption" }, spec.caption || spec.path.split("/").pop() || spec.path));
      element.setAttribute("data-self-interactive", "");
      element.setAttribute("contenteditable", "false");
      element.replaceChildren(fig);
    },
  };
}
