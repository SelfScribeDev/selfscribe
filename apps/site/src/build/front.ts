// The front page and the download cards. The front page is built here section by section,
// every document on it rendered at build time by the engine (the page works without
// JavaScript); src/client/home.ts then plays the hero's tours and makes its documents editable.

import { isolatedPreview } from './bodies.ts';
import { exampleCard } from './examples-page.ts';
import type { ExampleSource } from './examples.ts';
import { escapeAttr, escapeText } from './html.ts';
import { highlightPre, renderExample, renderSource } from './render.ts';
import { EXAMPLE_PATH, EXAMPLE_VARS, resolveVirtual } from '../shared/examples.ts';
import { tourIcon } from '../shared/tour-icons.ts';
import { TUTORIALS, durationLabel, textAt } from 'selfscribe/tutorials';

/** The client plugins the tours draw; the build emits their markers, the browser draws them. */
const TOUR_PLUGINS = ['view', 'chart', 'flow', 'poll', 'until', 'progress'];

/**
 * The hero's tours switch without the page's module script, which a browser will not run from a
 * page opened as a file (client/home.ts adds the keyboard, the playing and the editing).
 */
const TABS_INLINE = `(function () {
  var cards = document.querySelectorAll('.tour-card'), panels = document.querySelectorAll('.demo-panel');
  cards.forEach(function (t) {
    t.addEventListener('click', function () {
      var id = t.getAttribute('data-demo');
      cards.forEach(function (x) { var on = x === t; x.setAttribute('aria-selected', String(on)); x.tabIndex = on ? 0 : -1; });
      panels.forEach(function (p) { p.hidden = p.getAttribute('data-demo') !== id; });
    });
  });
})();`;

function rendered(source: string, plugins: readonly string[] = []): string {
  const r = plugins.length ? renderSource(source, { path: EXAMPLE_PATH, resolver: resolveVirtual, vars: { ...EXAMPLE_VARS }, plugins }) : renderExample(source);
  return isolatedPreview(r.html, r.css, r.style);
}

/**
 * The hero: the tours (shared with the app, `selfscribe/tutorials`), each drawn here as the
 * document it ends with, so the page reads well before any script runs. The client plays them.
 */
function hero(appUrl: string): string {
  const cards = TUTORIALS.map(
    (t, i) => `<button type="button" role="tab" class="tour-card${t.level === 'Boss' ? ' tour-card-boss' : ''}" id="demo-tab-${t.id}" aria-controls="demo-${t.id}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}" data-demo="${t.id}" title="${escapeAttr(t.promise)}"><span class="tour-card-icon">${tourIcon(t.icon, 16)}</span><span class="tour-card-text"><span class="tour-card-title">${escapeText(t.title)}</span><span class="tour-card-time">${t.level ? `<span class="tour-card-level">${escapeText(t.level)}</span> · ` : ''}${durationLabel(t)}</span></span><span class="tour-card-bar" aria-hidden="true"></span></button>`,
  ).join('');
  const panels = TUTORIALS.map((t, i) => {
    const text = textAt(t, t.steps.length);
    return `<div class="demo-panel" role="tabpanel" id="demo-${t.id}" aria-labelledby="demo-tab-${t.id}" data-demo="${t.id}" data-title="${escapeAttr(t.title)}" data-promise="${escapeAttr(t.promise)}"${i === 0 ? '' : ' hidden'}>
      <div class="demo-src" data-source="${escapeAttr(text)}">${highlightPre(`<pre><code>${escapeText(text)}</code></pre>`, text, 'selfscribe')}</div>
      <div class="demo-out">${rendered(text, TOUR_PLUGINS)}</div>
    </div>`;
  }).join('');
  const first = TUTORIALS[0];
  return `<section class="hero" aria-labelledby="hero-title">
  <div class="hero-glow" aria-hidden="true"></div>
  <div class="hero-text">
    <p class="hero-badge"><span class="dot" aria-hidden="true"></span>Free and open source · works offline</p>
    <h1 id="hero-title">Plain to write. <em>Rich to read.</em></h1>
    <p class="lede">Put a few lines at the top of any text file saying what its marks mean. Selfscribe turns the rest into a to-do list you can tick, a board, an invoice that adds itself up or a whole trip plan, and any editor can still open the file.</p>
    <div class="hero-actions">
      <a class="cta cta-primary" href="${escapeAttr(appUrl)}">Open the app <span aria-hidden="true">→</span></a>
      <a class="cta cta-ghost" href="download.html">Download</a>
      <a class="cta cta-ghost" href="guide-getting-started.html">Read the guide</a>
    </div>
  </div>
  <div class="tours">
  <figure class="demo" data-tours aria-label="Short tours: a document's text beside the page it makes; click the text any time to take over">
    <div class="demo-bar">
      <span class="demo-dots" aria-hidden="true"><i></i><i></i><i></i></span>
      <span class="demo-name"><strong data-tour-title>${escapeText(first?.title ?? '')}</strong><span data-tour-promise>${escapeText(first?.promise ?? '')}</span></span>
    </div>
    <div class="demo-panels">${panels}</div>
    <figcaption class="demo-foot">
      <span class="tour-ctl"><button type="button" class="tour-play" data-tour-play hidden aria-label="Watch the tour">${tourIcon('play', 14)}</button><span class="tour-label" data-tour-label>Click the text to edit it</span><span class="tour-steps" data-tour-steps role="group" aria-label="Steps" hidden></span></span>
      <span class="demo-timing" data-demo-timing aria-live="polite">Drawn by the Selfscribe engine</span>
      <span class="tour-actions" data-tour-actions></span>
    </figcaption>
  </figure>
  <div class="tour-picker" role="tablist" aria-label="Tours">${cards}</div>
  </div>
  <script>${TABS_INLINE}</script>
</section>`;
}

/** Examples for the gallery: rich pages that need no plugin, so they draw without JavaScript. */
const GALLERY = ['harbour-gazette', 'screenplay', 'recipe', 'group-chat', 'changelog', 'meeting-minutes', 'song-sheet', 'travel-journal', 'forum-post', 'org-notes'];

function gallery(examples: readonly ExampleSource[]): string {
  const picked = GALLERY.map((id) => examples.find((e) => e.id === id)).filter((e): e is ExampleSource => e !== undefined).slice(0, 8);
  const cards = picked
    .map((e) => {
      const r = renderExample(e.text);
      return exampleCard(e, 'example', isolatedPreview(r.html, r.css, r.style));
    })
    .join('');
  return `<section class="band" aria-labelledby="gallery-title">
  <div class="band-head"><p class="kicker">One format, any shape</p><h2 id="gallery-title">Every one of these is a text file.</h2><p>Each page below is drawn from its own file by the engine, while this site was built. Open one to see the rules at its top.</p></div>
  <div class="ex-grid">${cards}</div>
  <p class="band-more"><a class="cta cta-ghost" href="examples.html">See all the examples <span aria-hidden="true">→</span></a></p>
</section>`;
}

const STEPS: readonly { title: string; words: string; source: string }[] = [
  {
    title: 'Write',
    words: 'Start with plain text. Markdown works out of the box.',
    source: `# Harbour notes

The market opens at six.
NOTE: bring cash, the card reader is broken.`,
  },
  {
    title: 'Add a rule',
    words: 'One line says what a mark means. Here, NOTE: becomes a label.',
    source: `~~~ selfscribe
use markdown
word  NOTE:  -> strong  { color: #c2410c }
~~~
# Harbour notes

The market opens at six.
NOTE: bring cash, the card reader is broken.`,
  },
  {
    title: 'Make it yours',
    words: 'Name your colours once, with a shade for dark pages. Change one line, restyle everything.',
    source: `~~~ selfscribe
use markdown
palette  alert  #c2410c  dark #ff8a4c
class label  { padding: .1em .45em; border-radius: 5px; background: color-mix(in srgb, var(--alert) 14%, transparent) }
word  NOTE:  -> strong.label  { color: var(--alert) }
~~~
# Harbour notes

The market opens at six.
NOTE: bring cash, the card reader is broken.`,
  },
];

function steps(): string {
  const items = STEPS.map(
    (s, i) => `<li class="step">
      <div class="step-head"><span class="step-n">${i + 1}</span><div><h3>${escapeText(s.title)}</h3><p>${escapeText(s.words)}</p></div></div>
      <div class="step-body"><div class="step-src">${highlightPre(`<pre><code>${escapeText(s.source)}</code></pre>`, s.source, 'selfscribe')}</div><div class="step-out">${rendered(s.source)}</div></div>
    </li>`,
  ).join('');
  return `<section class="band" aria-labelledby="how-title">
  <div class="band-head"><p class="kicker">How it works</p><h2 id="how-title">Invent a mark in a minute.</h2><p>A rule says where to look, what to look for, what it becomes and how it looks. That is the whole idea.</p></div>
  <ol class="steps">${items}</ol>
</section>`;
}

const ICONS: Record<string, string> = {
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  table: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 4v16"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  slides: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
  share: '<path d="M12 3v12M7 8l5-5 5 5"/><path d="M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0"/><path d="M12 15v2"/>',
};

const FEATURES: readonly { icon: string; title: string; words: string; href: string }[] = [
  { icon: 'eye', title: 'Five ways to see it', words: 'The plain text, the text drawn as you type, typing on the finished page, the page alone, or side by side.', href: 'guide-getting-started.html' },
  { icon: 'table', title: 'Data that clicks', words: 'A few lines of CSV become a table, cards, a board, a calendar or a chart. Every click goes back into the text.', href: 'guide-data.html' },
  { icon: 'chart', title: 'Charts, diagrams, maths', words: 'Charts from numbers, diagrams from arrows, equations, music and chess, all from lines of text.', href: 'guide-plugins.html' },
  { icon: 'slides', title: 'Pages and slides', words: 'One line turns a document into a book to page through or a deck to present.', href: 'guide-pages-and-export.html' },
  { icon: 'share', title: 'Share it any way', words: 'PDF, Word, EPUB, a web page, a whole website, Markdown, or the text file itself. Or a copy for everyone on a list.', href: 'guide-how-to.html#send-it-to-someone' },
  { icon: 'lock', title: 'Nothing locked in', words: 'No account, no cloud, no code in documents. The file is yours and reads fine anywhere.', href: 'download.html' },
];

function features(): string {
  const tiles = FEATURES.map(
    (f) => `<li class="feature"><a href="${escapeAttr(f.href)}"><svg class="feature-icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[f.icon] ?? ''}</svg><h3>${escapeText(f.title)}</h3><p>${escapeText(f.words)}</p></a></li>`,
  ).join('');
  return `<section class="band" aria-labelledby="features-title">
  <div class="band-head"><p class="kicker">The app</p><h2 id="features-title">Selfscribe writes and draws it.</h2><p>For Windows, macOS, Linux and Android, or in the browser with nothing to install.</p></div>
  <ul class="features">${tiles}</ul>
  <p class="band-more"><a class="cta cta-ghost" href="guide-how-to.html">Everything you can do →</a></p>
</section>`;
}

const PLAIN = `~~~ selfscribe
use markdown
line  Ana: _  -> p.ana  { color: steelblue }
~~~
# Harbour notes

Ana: the market opens at six.`;

function justText(): string {
  return `<section class="band band-split" aria-labelledby="text-title">
  <div class="band-head"><p class="kicker">It's just text</p><h2 id="text-title">Open it in anything.</h2><p>A Selfscribe document is an ordinary text file. It diffs cleanly in Git, opens in Notepad, and turns into HTML from the command line. The rules travel with the words, so the file explains itself.</p>
    <ul class="ticks"><li>Any text editor, on any computer</li><li>Readable diffs and reviews in Git</li><li><code>self render notes.self</code> on the command line</li><li>The engine in your own site: WebAssembly, a few kilobytes of JavaScript</li></ul></div>
  <div class="term" aria-label="The same file in a text editor and on the command line">
    <div class="term-win"><div class="term-bar"><i></i><i></i><i></i><span>notes.self, in Notepad</span></div><pre><code>${escapeText(PLAIN)}</code></pre></div>
    <div class="term-win term-dark"><div class="term-bar"><i></i><i></i><i></i><span>Terminal</span></div><pre><code><span class="t-prompt">$</span> self render notes.self
${escapeText('<h1>Harbour notes</h1>')}
${escapeText('<p class="ana">Ana: the market opens at six.</p>')}</code></pre></div>
  </div>
</section>`;
}

function waysIn(appUrl: string): string {
  const snippet = `import { init, renderToHtml } from 'selfscribe';

await init();
const { html, css } = renderToHtml(text);`;
  return `<section class="band" aria-labelledby="ways-title">
  <div class="band-head"><p class="kicker">Start here</p><h2 id="ways-title">Four ways in.</h2></div>
  <div class="ways">
    <a class="way" href="${escapeAttr(appUrl)}"><span class="way-k">Write</span><strong>Open the app</strong><span>Start from an example, or a blank page. It works offline once opened, and installs from the browser.</span><span class="way-go">selfscriber.app →</span></a>
    <a class="way" href="read.html"><span class="way-k">Read</span><strong>Read a document</strong><span>Paste a document or drop its file, and read it as its page. Nothing is uploaded.</span><span class="way-go">Open the reader →</span></a>
    <a class="way" href="guide-getting-started.html"><span class="way-k">Learn</span><strong>Read the guide</strong><span>Five minutes from a blank page to your first rule, then a list of things you can do.</span><span class="way-go">Start here, then How to… →</span></a>
    <a class="way way-code" href="integrate.html"><span class="way-k">Build</span><strong>Use the engine</strong>${highlightPre(`<pre><code>${escapeText(snippet)}</code></pre>`, snippet, 'js')}<span class="way-go">Embed the engine →</span></a>
  </div>
</section>`;
}

/** The whole front page body, under the top bar. */
export function homeBody(appUrl: string, examples: readonly ExampleSource[]): string {
  return [hero(appUrl), gallery(examples), steps(), features(), justText(), waysIn(appUrl)].join('\n');
}

const PLATFORMS: readonly { os: string; name: string; note: string; items: readonly [string, string][] }[] = [
  { os: 'windows', name: 'Windows', note: '10 and 11', items: [['setup', 'Installer (.exe)'], ['msi', 'MSI package'], ['portable', 'Portable (.exe)']] },
  { os: 'macos', name: 'macOS', note: 'Apple silicon and Intel', items: [['dmg', 'Disk image (.dmg)']] },
  { os: 'linux', name: 'Linux', note: 'x86-64', items: [['appimage', 'AppImage'], ['deb', 'Debian, Ubuntu (.deb)'], ['rpm', 'Fedora, openSUSE (.rpm)']] },
  { os: 'android', name: 'Android', note: 'phones and tablets', items: [['apk', 'Android app (.apk)']] },
];

/** The download cards; the client fills in the latest release's files (links to it until then). */
/**
 * The pricing page's two cards: the app, free, and a donation. `checkoutUrl` is the Stripe
 * Payment Link (CHECKOUT_URL in store.ts, docs/RELEASING.md).
 */
export function pricingBox(checkoutUrl: string, appUrl: string): string {
  const list = (items: string[]): string => `<ul class="dl-list price-list">${items.map((i) => `<li>${i}</li>`).join('')}</ul>`;
  return `<section class="pricing" id="buy" aria-label="Free, and donations">
  <div class="dl-grid price-grid">
    <div class="dl-card"><h2 class="dl-os">Free</h2><p class="price">$0</p><p class="dl-note">in the browser and the app</p>${list(['Every feature, with nothing locked', 'Word, EPUB, LaTeX and website export', 'Mail merge and automations', 'Data, charts, maths and flashcards'])}<p><a class="cta cta-ghost" href="${escapeAttr(appUrl)}">Open the app <span aria-hidden="true">↗</span></a></p></div>
    <div class="dl-card dl-mine"><h2 class="dl-os">Donate</h2><p class="price">$29 <span class="price-once">suggested, once</span></p><p class="dl-note">not a subscription</p>${list(['Pays for signing, domains and hosting', 'A supporter key, for all your computers', 'The occasional note in the app stops'])}<p><a class="cta cta-primary" href="${escapeAttr(checkoutUrl)}" data-checkout>Donate <span aria-hidden="true">→</span></a></p></div>
  </div>
</section>`;
}

/**
 * The thank-you page's key: `client/thanks.ts` asks the key service at `keysUrl` for the key of
 * the session in the page's address, and shows it with Copy (D266).
 */
export function thanksBox(keysUrl: string): string {
  return `<section class="thanks-key" data-keys="${escapeAttr(keysUrl)}" aria-label="Your supporter key">
  <p class="thanks-status" data-thanks-status aria-live="polite">Getting your supporter key…</p>
  <noscript><p>This page needs JavaScript to get your key.</p></noscript>
  <div data-thanks-got hidden>
    <p class="thanks-name" data-thanks-name>Your supporter key</p>
    <code class="thanks-code" data-thanks-key></code>
    <p class="thanks-actions"><button type="button" class="cta cta-primary" data-thanks-copy>Copy the key</button><a class="cta cta-ghost" data-thanks-open href="#">Add it to the app</a></p>
  </div>
</section>`;
}

export function downloadsBox(repo: string, appUrl: string): string {
  const latest = `https://github.com/${repo}/releases/latest`;
  const item = ([k, label]: readonly [string, string]): string => `<li data-kind="${k}"><a href="${latest}">${label}</a><span class="dl-size"></span></li>`;
  const cards = PLATFORMS.map((p) => `<div class="dl-card" data-os="${p.os}"><h2 class="dl-os">${p.name}</h2><p class="dl-note">${p.note}</p><ul class="dl-list">${p.items.map(item).join('')}</ul></div>`).join('');
  return `<section class="downloads" data-repo="${escapeAttr(repo)}" aria-label="Downloads">
  <div class="dl-main" data-dl-main hidden><a class="cta cta-primary cta-big" data-dl-primary href="${latest}">Download</a><span class="dl-main-note" data-dl-primary-note></span></div>
  <p class="dl-status" data-dl-status>The latest release: <a href="${latest}">on GitHub</a>.</p>
  <div class="dl-grid">${cards}<div class="dl-card dl-web"><h2 class="dl-os">In the browser</h2><p class="dl-note">nothing to install</p><ul class="dl-list"><li><a href="${escapeAttr(appUrl)}">Open selfscriber.app</a></li>${item(['web', 'The web app, to host yourself (.zip)'])}${item(['wasm', 'The engine alone (WebAssembly)'])}</ul></div></div>
</section>`;
}
