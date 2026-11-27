// Where releases and the source live, from tools/release.json (docs/RELEASING.md):
//
//   releases  the public GitHub repository that holds every release: installers, the web app,
//             the engine and latest.json, which installed desktop apps check for updates
//   source    the public source repository, or "" while the source is private: the site then
//             links to no source file
//   updates   the address the desktop apps ask first for latest.json: on this site, which
//             sends it on to the latest release (`_redirects`), so the files can move without
//             a new app
//   embed     the GitHub repository and version range of the built embed, which jsDelivr
//             serves (`SelfScribeDev/embed@0.1`), or "" before it is published: the site then
//             shows no embed snippet

import { readFileSync } from 'node:fs';

interface ReleaseFile {
  releases?: string;
  /** The older name of `releases`. */
  repo?: string;
  source?: string;
  updates?: string;
  embed?: string;
}

const file = JSON.parse(readFileSync(new URL('../../../../tools/release.json', import.meta.url), 'utf8')) as ReleaseFile;

/** `owner/name` of the public repository with the releases. */
export const RELEASES_REPO = file.releases ?? file.repo ?? 'SelfScribeDev/selfscribe';

/** The releases repository on GitHub. */
export const RELEASES_URL = `https://github.com/${RELEASES_REPO}`;

/** The public source repository on GitHub, or null while the source is private. */
export const SOURCE_URL: string | null = file.source ? `https://github.com/${file.source}` : null;

/** The desktop apps' first update address (tauri.conf.json `plugins.updater.endpoints`). */
export const UPDATES_URL = file.updates ?? '';

/** The built embed's repository and range (`SelfScribeDev/embed@0.1`), or null before it is published. */
export const EMBED_PACKAGE: string | null = file.embed ? file.embed : null;

/** The latest release's latest.json, where the site's update address leads. */
export const LATEST_JSON = `${RELEASES_URL}/releases/latest/download/latest.json`;

/**
 * The site's `_redirects` (Cloudflare Pages, Netlify): the update address on this site leads
 * to the latest release's latest.json. Empty when the update address is on another host.
 */
export function redirects(siteOrigin = 'https://selfscribe.dev'): string {
  if (!UPDATES_URL.startsWith(`${siteOrigin}/`)) return '';
  return `${UPDATES_URL.slice(siteOrigin.length)} ${LATEST_JSON} 302\n`;
}
