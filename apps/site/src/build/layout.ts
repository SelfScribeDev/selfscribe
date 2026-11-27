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
}

/** Where the app lives. Releases and the source: tools/release.json (release.ts). */
export const APP_URL = 'https://selfscriber.app';
export { RELEASES_REPO, RELEASES_URL, SOURCE_URL } from './release.ts';

/** Sets the stored theme before first paint (no flash); no stored theme follows the system. */
const THEME_INIT =
  "(function(){try{var d=document.documentElement,t=localStorage.getItem('self-site-theme');if(t==='light'||t==='dark')d.setAttribute('data-theme',t)}catch(e){}})();";

const FAVICON =
  "data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 1024 1024%22%3E%3Cdefs%3E%3ClinearGradient id=%22g%22 x1=%220%22 y1=%220%22 x2=%221%22 y2=%221%22%3E%3Cstop offset=%220%22 stop-color=%22%23f28a4b%22/%3E%3Cstop offset=%22.55%22 stop-color=%22%23d9531f%22/%3E%3Cstop offset=%221%22 stop-color=%22%23a8340f%22/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect x=%2232%22 y=%2232%22 width=%22960%22 height=%22960%22 rx=%22230%22 fill=%22url(%23g)%22/%3E%3Cpath d=%22M512 512C600 548 678 575 678 640C678 724 604 774 506 774C426 774 364 744 330 690%22 fill=%22none%22 stroke=%22%23f3d2b8%22 stroke-width=%22124%22/%3E%3Ccircle cx=%22330%22 cy=%22690%22 r=%2262%22 fill=%22%23f3d2b8%22/%3E%3Cpath d=%22M676 352C646 282 584 250 508 250C414 250 346 304 346 382C346 452 424 482 512 512%22 fill=%22none%22 stroke=%22%23fff8f1%22 stroke-width=%22124%22/%3E%3Ccircle cx=%22676%22 cy=%22352%22 r=%2262%22 fill=%22%23fff8f1%22/%3E%3Ccircle cx=%22738%22 cy=%22764%22 r=%2240%22 fill=%22%23fff8f1%22/%3E%3C/svg%3E";

/** The mark (design/icon.svg), drawn in the accent so it follows the look and the theme. */
export const MARK =
  '<svg class="mark" viewBox="0 0 1024 1024" aria-hidden="true"><rect x="32" y="32" width="960" height="960" rx="230" fill="var(--accent)"/><g fill="none" stroke="var(--accent-fg)" stroke-width="124"><path d="M512 512C600 548 678 575 678 640C678 724 604 774 506 774C426 774 364 744 330 690" stroke-opacity=".8"/><path d="M676 352C646 282 584 250 508 250C414 250 346 304 346 382C346 452 424 482 512 512"/></g><circle cx="330" cy="690" r="62" fill="var(--accent-fg)" fill-opacity=".8"/><circle cx="676" cy="352" r="62" fill="var(--accent-fg)"/><circle cx="738" cy="764" r="40" fill="var(--accent-fg)"/></svg>';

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
    // The two faces the first screen uses, fetched with the page rather than after the CSS.
    '<link rel="preload" href="assets/fonts/instrument-sans.woff2" as="font" type="font/woff2" crossorigin>',
    '<link rel="stylesheet" href="assets/site.css">',
    '<link rel="stylesheet" href="assets/doc.css">',
    ...[...assets.css, ...extraCss].map((c) => `<link rel="stylesheet" href="${escapeAttr(c)}">`),
    `<script type="module" src="${escapeAttr(script)}"></script>`,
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
  { label: 'Playground', file: 'playground.html', groups: [] },
  { label: 'Read', file: 'read.html', groups: [] },
  { label: 'Spec', file: '01-kernel.html', groups: ['Specification'], fold: 1 },
];

function topbar(page: PageDef): string {
  const nav = SECTIONS.map((s) => {
    const cur = page.file === s.file || s.groups.includes(page.group) ? ' aria-current="page"' : '';
    return `<a href="${s.file}"${s.fold ? ` data-fold="${s.fold}"` : ''}${cur}>${s.label}</a>`;
  }).join('');
  return (
    '<header class="topbar">' +
    `<a class="brand" href="index.html" aria-label="Selfscribe, home">${MARK}<span class="wordmark">Selfscribe</span></a>` +
    `<nav class="topnav" aria-label="Sections">${nav}</nav>` +
    '<span class="topbar-gap"></span>' +
    `<a class="top-link" href="pricing.html" data-fold="2"${page.id === 'pricing' ? ' aria-current="page"' : ''}>Pricing</a>` +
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
    `<span><a href="${SOURCE_URL ?? `${RELEASES_URL}/releases`}">GitHub</a> · <a href="${APP_URL}">selfscriber.app</a> · <a href="download.html">Download</a> · <a href="pricing.html">Pricing</a></span>` +
    `<span><a href="terms.html">Terms</a> · <a href="privacy.html">Privacy</a> · <a href="refunds.html">Refunds</a> · <a href="licensing.html">Licences</a></span>` +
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
    head(page, 'Selfscribe', assets, script),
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
