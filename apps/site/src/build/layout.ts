// The page shell: head, top bar, navigation with the page's own outline, footer. Relative URLs
// only. One look, light or dark (the system's, or the reader's choice in the top bar).

import { escapeAttr, escapeText } from './html.ts';
import { PAGES, type PageDef } from './pages.ts';
import type { TocEntry } from './render.ts';
import { RELEASES_URL, SOURCE_URL } from './release.ts';

export interface Assets {
  /** Script entry per client bundle (`docs`, `playground`), relative to dist/. */
  scripts: Record<string, string>;
  /** Preloaded CSS of those bundles, if Vite split any out. */
  css: string[];
  /** The chunks' loader (src/client/load.ts), minified, inlined into every page. */
  loader: string;
}

/** Where the app lives. Releases and the source: tools/release.json (release.ts). */
export const APP_URL = 'https://app.selfscribe.dev';
export { RELEASES_REPO, RELEASES_URL, SOURCE_URL } from './release.ts';

/**
 * Sets the stored theme before first paint (no flash); no stored theme follows the system. From a
 * web server it also starts the first screen's face with the page. A page opened from disk gets
 * `is-file` instead: a browser fetches no font from file:// (FONTS_FROM_DISK has them).
 */
const THEME_INIT =
  "(function(){var d=document.documentElement;try{var t=localStorage.getItem('self-site-theme');if(t==='light'||t==='dark')d.setAttribute('data-theme',t)}catch(e){}if(location.protocol==='file:'){d.classList.add('is-file');return}var l=document.createElement('link');l.rel='preload';l.as='font';l.type='font/woff2';l.crossOrigin='';l.href='assets/fonts/instrument-sans.woff2';document.head.appendChild(l)})();";

/**
 * Opened from disk, the faces come from fonts-file.css, which holds them as data: URLs. It goes
 * after site.css, so its faces replace site.css's and the browser never asks for the files.
 */
const FONTS_FROM_DISK = "if(location.protocol==='file:')document.write('<link rel=\"stylesheet\" href=\"assets/fonts-file.css\">');";

/**
 * The mark: an S that is a ruler along its top and a pencil at its end, on a tile. The same
 * drawing as the app's (apps/editor/src/ui/brand.tsx, `logoSvg`; test/mark.test.ts keeps them
 * the same). The ruler's marks are cut out of the S, so the tile shows through them.
 */
export const MARK_S = 'M388 140H226A58 58 0 0 0 226 256H286A58 58 0 0 1 286 372H190';
const MARK_TICKS: readonly [number, number][] = [
  [228, 58],
  [288, 32],
  [348, 58],
];

/** The mark as SVG text: `tile` behind, `ink` for the S, `soft` for the pencil's wood. */
export function markSvg(tile: string, ink: string, soft: string, id: string, attrs = ''): string {
  const ticks = MARK_TICKS.map(([x, h]) => `<rect x="${x}" y="90" width="20" height="${h}"/>`).join('');
  return (
    `<svg${attrs} viewBox="0 0 512 512">` +
    `<defs><mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512"><rect width="512" height="512" fill="#fff"/><g fill="#000">${ticks}</g></mask></defs>` +
    `<rect width="512" height="512" rx="112" fill="${tile}"/>` +
    `<path d="${MARK_S}" fill="none" stroke="${ink}" stroke-width="100" stroke-linejoin="round" mask="url(#${id})"/>` +
    `<path d="M190 322L100 372L190 422Z" fill="${soft}"/>` +
    `<path d="M136 352L100 372L136 392Z" fill="${ink}"/>` +
    `</svg>`
  );
}

/** The tab's icon: the mark in the site's light-theme accent. */
const FAVICON = `data:image/svg+xml,${encodeURIComponent(markSvg('#d9531f', '#ffffff', '#f2c8b7', 'm', ' xmlns="http://www.w3.org/2000/svg"'))}`;

/** The mark in the header, drawn in the accent so it follows the theme. */
export const MARK = markSvg('var(--accent)', 'var(--accent-fg)', 'color-mix(in srgb, var(--accent-fg) 68%, var(--accent))', 'site-mark', ' class="mark" aria-hidden="true"');

const MENU = '<svg class="icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>';

const SUN_MOON =
  '<svg class="icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path class="i-moon" d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/><g class="i-sun"><circle cx="12" cy="12" r="4.2"/><path d="M12 1.5v3M12 19.5v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M1.5 12h3M19.5 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/></g></svg>';

function head(page: PageDef, title: string, assets: Assets, script: string, extraCss: readonly string[] = []): string {
  const full = page.id === 'home' ? 'Selfscribe: plain to write, rich to read' : `${title} · Selfscribe`;
  return [
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escapeText(full)}</title>`,
    `<meta name="description" content="${escapeAttr(page.description)}">`,
    `<meta property="og:title" content="${escapeAttr(full)}">`,
    `<meta property="og:description" content="${escapeAttr(page.description)}">`,
    '<meta property="og:site_name" content="Selfscribe">',
    `<link rel="icon" href="${FAVICON}">`,
    `<script>${THEME_INIT}</script>`,
    '<link rel="stylesheet" href="assets/site.css">',
    '<link rel="stylesheet" href="assets/doc.css">',
    // The drawing fonts (`draw bar` in a rule): a browser fetches one only where it is used.
    '<link rel="stylesheet" href="assets/draw.css">',
    ...[...assets.css, ...extraCss].map((c) => `<link rel="stylesheet" href="${escapeAttr(c)}">`),
    `<script>${FONTS_FROM_DISK}</script>`,
    // Classic scripts, not modules: they also run from a page opened from disk (load.ts).
    script ? `<script>${assets.loader};__ssMain(${JSON.stringify(script).replace(/</g, '\\u003c')})</script>` : '',
    '</head>',
  ].join('\n');
}

/**
 * The first page of each top-bar section, and the groups it stands for. `fold` is when a narrower
 * window leaves it out of the bar (site.css): 1 first, then 2. What is folded stays in the page
 * list (and the menu), so the least used go first.
 */
export const SECTIONS: readonly { label: string; file: string; groups: readonly PageDef['group'][]; fold?: 1 | 2 }[] = [
  { label: 'Guide', file: 'guide-getting-started.html', groups: ['Guide'] },
  { label: 'Build', file: 'integrate.html', groups: ['Build'] },
  { label: 'Dictionary', file: 'dictionary.html', groups: ['Reference'], fold: 2 },
  { label: 'Examples', file: 'examples.html', groups: [] },
  { label: 'Fonts', file: 'fonts.html', groups: [], fold: 2 },
  { label: 'Playground', file: 'playground.html', groups: [] },
  { label: 'Read', file: 'read.html', groups: [] },
  { label: 'Spec', file: '01-kernel.html', groups: ['Specification'], fold: 1 },
];

function topbar(page: PageDef): string {
  const nav = SECTIONS.map((s) => {
    // A page made from a section's page (an example's, from Examples) is in that section too.
    const here = page.file === s.file || PAGES.find((p) => p.file === s.file)?.id === page.id || s.groups.includes(page.group);
    const cur = here ? ' aria-current="page"' : '';
    return `<a href="${s.file}"${s.fold ? ` data-fold="${s.fold}"` : ''}${cur}>${s.label}</a>`;
  }).join('');
  return (
    '<header class="topbar">' +
    `<a class="brand" href="index.html" aria-label="Selfscribe, home">${MARK}<span class="wordmark">Selfscribe</span></a>` +
    `<nav class="topnav" aria-label="Sections">${nav}</nav>` +
    '<span class="topbar-gap"></span>' +
    `<a class="top-link" href="download.html"${page.id === 'download' ? ' aria-current="page"' : ''}>Download</a>` +
    `<a class="open-app" href="${APP_URL}">Open the app <span aria-hidden="true">↗</span></a>` +
    `<button type="button" id="theme-toggle" class="icon-btn" aria-label="Toggle dark mode" title="Toggle dark mode">${SUN_MOON}</button>` +
    `<button type="button" id="menu-toggle" class="icon-btn menu-btn" aria-label="Menu" aria-expanded="false" aria-controls="site-menu">${MENU}</button>` +
    '</header>'
  );
}

/** The page list; the current page carries its own outline (the "outline rail"). */
function sidebar(page: PageDef, toc: TocEntry[]): string {
  const groups = new Map<string, PageDef[]>();
  for (const p of PAGES) groups.set(p.group, [...(groups.get(p.group) ?? []), p]);
  let out = '<nav class="sidebar" id="site-menu" aria-label="Pages">';
  for (const [group, pages] of groups) {
    out += `<div class="nav-group"><div class="nav-title">${escapeText(group)}</div><ul>`;
    for (const p of pages) {
      const here = p.id === page.id;
      out += `<li><a href="${p.file}"${here ? ' aria-current="page"' : ''}>${escapeText(p.nav)}</a>`;
      if (here && toc.length >= 2) {
        out += '<ul class="outline" aria-label="On this page">';
        for (const t of toc) out += `<li class="toc-${t.level}"><a href="#${escapeAttr(t.id)}">${escapeText(t.text)}</a></li>`;
        out += '</ul>';
      }
      out += '</li>';
    }
    out += '</ul></div>';
  }
  return `${out}</nav>`;
}

function footer(page: PageDef): string {
  // The page's source files, while the source is public; else none.
  const src =
    page.sources.length > 0 && SOURCE_URL
      ? `Source: ${page.sources.map((s) => `<a href="${SOURCE_URL}/blob/main/${escapeAttr(s)}"><code>${escapeText(s)}</code></a>`).join(', ')}. `
      : '';
  return (
    '<footer class="footer">' +
    `<p>${src}Drawn by Selfscribe itself when the site was built. The examples run the same engine in your browser.</p>` +
    '<p class="footer-row">' +
    `<span><a href="${SOURCE_URL ?? `${RELEASES_URL}/releases`}">GitHub</a> · <a href="${APP_URL}">Web app</a> · <a href="download.html">Download</a> · <a href="donate.html">Donate</a></span>` +
    `<span><a href="terms.html">Terms</a> · <a href="privacy.html">Privacy</a> · <a href="licensing.html">Licences</a></span>` +
    '</p>' +
    '</footer>'
  );
}

/** A documentation page: the pages and this page's outline, then the article with its margin. */
export function docPage(page: PageDef, title: string, body: string, toc: TocEntry[], assets: Assets, maxDecision: number, entry = 'docs'): string {
  const script = assets.scripts[entry] ?? assets.scripts['docs'] ?? '';
  return [
    head(page, title, assets, script),
    `<body class="page page-${page.id}" data-max-decision="${maxDecision}">`,
    '<a class="skip" href="#main">Skip to content</a>',
    topbar(page),
    '<div class="layout">',
    sidebar(page, toc),
    `<main id="main" class="content"><article class="self-doc proof">\n${body}\n</article>${footer(page)}</main>`,
    '</div>',
    '</body>',
    '</html>',
    '',
  ].join('\n');
}

/** The front page: its own sections (front.ts), without the page list. */
export function homePage(page: PageDef, body: string, assets: Assets): string {
  const script = assets.scripts['home'] ?? assets.scripts['docs'] ?? '';
  return [
    head(page, 'Selfscribe', assets, script, ['assets/showcase.css']),
    '<body class="page page-home">',
    '<a class="skip" href="#main">Skip to content</a>',
    topbar(page),
    `<main id="main" class="home">\n${body}\n</main>`,
    `<div class="home-foot">${footer(page)}</div>`,
    '</body>',
    '</html>',
    '',
  ].join('\n');
}

/**
 * A page that needs the whole width and no page list: the examples gallery and the page of each
 * example. `kind` names it for the stylesheet (`page-gallery`, `page-example`).
 */
export function widePage(page: PageDef, title: string, body: string, assets: Assets, kind: string, entry = 'examples'): string {
  const script = assets.scripts[entry] ?? assets.scripts['docs'] ?? '';
  return [
    head(page, title, assets, script, ['assets/showcase.css']),
    `<body class="page page-${page.id} page-${kind}">`,
    '<a class="skip" href="#main">Skip to content</a>',
    topbar(page),
    `<main id="main" class="wide">\n${body}\n</main>`,
    `<div class="home-foot">${footer(page)}</div>`,
    '</body>',
    '</html>',
    '',
  ].join('\n');
}

/**
 * The reader (reader.ts): the page that opens a document, then becomes it. Its own stylesheet,
 * and the footer only while no document is open.
 */
export function readerPage(page: PageDef, title: string, body: string, assets: Assets): string {
  const script = assets.scripts['reader'] ?? '';
  return [
    head(page, title, assets, script, ['assets/reader.css']),
    `<body class="page page-${page.id}">`,
    '<a class="skip" href="#main">Skip to content</a>',
    topbar(page),
    body,
    `<div class="rd-foot">${footer(page)}</div>`,
    '</body>',
    '</html>',
    '',
  ].join('\n');
}

/** The playground page: full-height app under the top bar. */
export function appPage(page: PageDef, title: string, body: string, assets: Assets): string {
  const script = assets.scripts['playground'] ?? '';
  return [
    head(page, title, assets, script),
    `<body class="page app page-${page.id}">`,
    topbar(page),
    body,
    '</body>',
    '</html>',
    '',
  ].join('\n');
}
