// The front page and the download cards. The front page is built here section by section,
// every document on it rendered at build time by the engine (the page works without
// JavaScript); src/client/home.ts then plays the hero's tours and makes its documents editable.

import { isolatedPreview } from './bodies.ts';
import { exampleCard } from './examples-page.ts';
import type { ExampleSource } from './examples.ts';
import { escapeAttr, escapeText } from './html.ts';
import { highlightPre, renderExample, renderSource } from './render.ts';
import { fontBand, lengthBand, shotBand, slideBand } from './wonder.ts';
import { EXAMPLE_PATH, EXAMPLE_VARS, resolveVirtual } from '../shared/examples.ts';
import { tourIcon } from '../shared/tour-icons.ts';
import { TUTORIALS, durationLabel, textAt } from 'selfscribe/tutorials';
import { highlightHtml } from 'selfscribe-plugins';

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

/** Where the engine's source is public (the app's is not). */
const ENGINE_SOURCE = 'https://github.com/SelfScribeDev';

/**
 * Coloured code whose long lines wrap under their own start, each line indented past it, so a
 * wrapped rule still reads as one line (site.css `.wrap-pre`).
 */
function wrappedCode(text: string, lang: string): string {
  const html = highlightHtml(text, lang, { lines: true }) ?? escapeText(text);
  return `<pre class="selfhl-pre wrap-pre"><code class="selfhl">${markRules(text, html)}</code></pre>`;
}

/**
 * The rules block's lines get `is-rule`: they are written in columns, so they keep their lines
 * (site.css), as the editor's do once the text is editable.
 */
function markRules(text: string, html: string): string {
  const lines = text.split('\n');
  if (!/^~~~ +selfscribe\s*$/i.test(lines[0] ?? '')) return html;
  const close = lines.findIndex((l, i) => i > 0 && /^~~~\s*$/.test(l));
  if (close < 0) return html;
  let n = 0;
  return html.replace(/<span class="selfhl-line">/g, (m) => (n++ <= close ? '<span class="selfhl-line is-rule">' : m));
}

function rendered(source: string, plugins: readonly string[] = []): string {
  const r = plugins.length ? renderSource(source, { path: EXAMPLE_PATH, resolver: resolveVirtual, vars: { ...EXAMPLE_VARS }, plugins }) : renderExample(source);
  return isolatedPreview(r.html, r.css, r.style, r.vars);
}

/**
 * The hero: the tours (shared with the app, `selfscribe/tutorials`), each drawn here as the
 * document it ends with, so the page reads well before any script runs. The client plays them.
 */
function hero(appUrl: string): string {
  const cards = TUTORIALS.map(
    (t, i) => `<button type="button" role="tab" class="tour-card${t.level === 'Boss' ? ' tour-card-boss' : ''}" id="demo-tab-${t.id}" aria-controls="demo-${t.id}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}" data-demo="${t.id}" title="${escapeAttr(t.promise)}"><span class="tour-card-title">${escapeText(t.title)}</span><span class="tour-card-time">${t.level ? `${escapeText(t.level)} · ` : ''}${durationLabel(t)}</span><span class="tour-card-bar" aria-hidden="true"></span></button>`,
  ).join('');
  const panels = TUTORIALS.map((t, i) => {
    const text = textAt(t, t.steps.length);
    return `<div class="demo-panel" role="tabpanel" id="demo-${t.id}" aria-labelledby="demo-tab-${t.id}" data-demo="${t.id}" data-title="${escapeAttr(t.title)}" data-promise="${escapeAttr(t.promise)}"${i === 0 ? '' : ' hidden'}>
      <div class="demo-src" data-source="${escapeAttr(text)}">${wrappedCode(text, 'selfscribe')}</div>
      <div class="demo-out">${rendered(text, TOUR_PLUGINS)}</div>
    </div>`;
  }).join('');
  const first = TUTORIALS[0];
  return `<section class="hero" aria-labelledby="hero-title">
  <div class="hero-text">
    <h1 id="hero-title">Plain to write. <em>Rich to read.</em></h1>
    <p class="lede">Put a few lines at the top of any text file saying what its marks mean. Selfscribe turns the rest into a to-do list you can tick, a board, an invoice that adds itself up or a whole trip plan, and any editor can still open the file.</p>
    <div class="hero-actions">
      <a class="cta cta-primary" href="${escapeAttr(appUrl)}">Open the app</a>
      <a class="cta cta-ghost" href="download.html">Download</a>
    </div>
    <p class="hero-note">Free to use, and it works offline. The <a href="${escapeAttr(ENGINE_SOURCE)}">engine is open source</a>.</p>
  </div>
  <div class="tours">
  <figure class="demo" data-tours aria-label="Short tours: a document's text beside the page it makes">
    <div class="demo-bar">
      <span class="demo-name"><strong data-tour-title>${escapeText(first?.title ?? '')}</strong><span data-tour-promise>${escapeText(first?.promise ?? '')}</span></span>
    </div>
    <div class="demo-panels">${panels}</div>
    <figcaption class="demo-foot">
      <span class="tour-ctl"><button type="button" class="tour-play" data-tour-play hidden aria-label="Watch the tour">${tourIcon('play', 12)}</button><span class="tour-label" data-tour-label>The text, and the page it makes</span><span class="tour-steps" data-tour-steps role="group" aria-label="Steps" hidden></span></span>
      <span class="demo-timing" data-demo-timing aria-live="polite"></span>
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
  const picked = GALLERY.map((id) => examples.find((e) => e.id === id)).filter((e): e is ExampleSource => e !== undefined).slice(0, 4);
  const cards = picked
    .map((e) => {
      const r = renderExample(e.text);
      return exampleCard(e, 'example', isolatedPreview(r.html, r.css, r.style, r.vars));
    })
    .join('');
  return `<section class="band" aria-labelledby="gallery-title">
  <div class="band-head"><h2 id="gallery-title">Every one of these is a text file.</h2><p>Each page is drawn from its own file by the engine. Open one to read the rules at its top.</p></div>
  <div class="ex-grid">${cards}</div>
  <p class="band-more"><a href="examples.html">See all the examples</a></p>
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
word  NOTE:  -> strong  { #c2410c }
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
class label  { pad 0.1em 0.45em  round 5px  tint alert 14% }
word  NOTE:  -> strong.label  { alert }
~~~
# Harbour notes

The market opens at six.
NOTE: bring cash, the card reader is broken.`,
  },
];

function steps(): string {
  const items = STEPS.map(
    (s, i) => `<li class="step">
      <h3><span class="step-n">${i + 1}</span>${escapeText(s.title)}</h3>
      <p>${escapeText(s.words)}</p>
      <div class="step-body"><div class="step-src">${wrappedCode(s.source, 'selfscribe')}</div><div class="step-out">${rendered(s.source)}</div></div>
    </li>`,
  ).join('');
  return `<section class="band" aria-labelledby="how-title">
  <div class="band-head"><h2 id="how-title">Invent a mark in a minute.</h2><p>A rule says where to look, what to look for, what it becomes and how it looks.</p></div>
  <ol class="steps">${items}</ol>
</section>`;
}

const FEATURES: readonly { title: string; words: string; href: string }[] = [
  { title: 'Five ways to see it', words: 'The plain text, the text drawn as you type, typing on the finished page, the page alone, or side by side.', href: 'guide-getting-started.html' },
  { title: 'Data that clicks', words: 'A few lines of CSV become a table, cards, a board, a calendar or a chart. Every click goes back into the text.', href: 'guide-data.html' },
  { title: 'Charts, diagrams, maths', words: 'Charts from numbers, diagrams from arrows, equations, music and chess, all from lines of text.', href: 'guide-plugins.html' },
  { title: 'Pages and slides', words: 'One line turns a document into a book to page through or a deck to present.', href: 'guide-pages-and-export.html' },
  { title: 'Share it any way', words: 'PDF, Word, EPUB, a web page, a whole website, Markdown, or the text file itself. Or a copy for everyone on a list.', href: 'guide-pages-and-export.html#send-it-to-someone' },
  { title: 'Nothing locked in', words: 'No account, no cloud, no code in documents. The file is yours and reads fine anywhere.', href: 'download.html' },
];

function features(): string {
  const tiles = FEATURES.map((f) => `<li class="feature"><a href="${escapeAttr(f.href)}"><h3>${escapeText(f.title)}</h3><p>${escapeText(f.words)}</p></a></li>`).join('');
  return `<section class="band" aria-labelledby="features-title">
  <div class="band-head"><h2 id="features-title">The app writes and draws it.</h2><p>For Windows, macOS, Linux and Android, or in the browser with nothing to install.</p></div>
  <ul class="features">${tiles}</ul>
  <p class="band-more"><a href="guide-writing.html">Everything you can do</a></p>
</section>`;
}

const PLAIN = `~~~ selfscribe
use markdown
line  Ana: _  -> p.ana  { steelblue }
~~~
# Harbour notes

Ana: the market opens at six.`;

function justText(): string {
  return `<section class="band band-split" aria-labelledby="text-title">
  <div class="band-head"><h2 id="text-title">Open it in anything.</h2><p>A Selfscribe document is an ordinary text file. It diffs cleanly in Git, opens in Notepad, and turns into HTML from the command line. The rules travel with the words, so the file explains itself.</p>
    <ul class="ticks"><li>Any text editor, on any computer</li><li>Readable diffs and reviews in Git</li><li><code>self render notes.self</code> on the command line</li><li>The engine in your own site: WebAssembly and a few kilobytes of JavaScript</li></ul></div>
  <div class="term" aria-label="The same file in a text editor and on the command line">
    <figure class="term-win"><figcaption>notes.self</figcaption><pre><code>${escapeText(PLAIN)}</code></pre></figure>
    <figure class="term-win"><figcaption>Terminal</figcaption><pre><code><span class="t-prompt">$</span> self render notes.self
${escapeText('<h1>Harbour notes</h1>')}
${escapeText('<p class="ana">Ana: the market opens at six.</p>')}</code></pre></figure>
  </div>
</section>`;
}

function waysIn(appUrl: string): string {
  const snippet = `import { init, renderToHtml } from 'selfscribe';

await init();
const { html, css } = renderToHtml(text);`;
  return `<section class="band" aria-labelledby="ways-title">
  <div class="band-head"><h2 id="ways-title">Four ways in.</h2></div>
  <div class="ways">
    <a class="way" href="${escapeAttr(appUrl)}"><span class="way-k">Write</span><strong>Open the app</strong><span>Start from an example, or a blank page. It works offline once opened, and installs from the browser.</span><span class="way-go">app.selfscribe.dev</span></a>
    <a class="way" href="read.html"><span class="way-k">Read</span><strong>Read a document</strong><span>Paste a document or drop its file, and read it as its page. Nothing is uploaded.</span><span class="way-go">Open the reader</span></a>
    <a class="way" href="guide-getting-started.html"><span class="way-k">Learn</span><strong>Read the guide</strong><span>Five minutes from a blank page to your first rule, then short pages on everything else.</span><span class="way-go">Start the guide</span></a>
    <a class="way way-code" href="integrate.html"><span class="way-k">Build</span><strong>Use the engine</strong>${highlightPre(`<pre><code>${escapeText(snippet)}</code></pre>`, snippet, 'js')}<span class="way-go">Embed the engine</span></a>
  </div>
</section>`;
}

/** The whole front page body, under the top bar. */
export function homeBody(appUrl: string, examples: readonly ExampleSource[]): string {
  return [hero(appUrl), slideBand((t) => wrappedCode(t, 'selfscribe')), gallery(examples), steps(), features(), justText(), lengthBand(), shotBand(), fontBand(), waysIn(appUrl)].join('\n');
}

const PLATFORMS: readonly { os: string; name: string; note: string; items: readonly [string, string][] }[] = [
  { os: 'windows', name: 'Windows', note: '10 and 11', items: [['setup', 'Installer (.exe)'], ['msi', 'MSI package'], ['portable', 'Portable (.exe)']] },
  { os: 'macos', name: 'macOS', note: 'Apple silicon and Intel', items: [['dmg', 'Disk image (.dmg)']] },
  { os: 'linux', name: 'Linux', note: 'x86-64', items: [['appimage', 'AppImage'], ['deb', 'Debian, Ubuntu (.deb)'], ['rpm', 'Fedora, openSUSE (.rpm)']] },
  { os: 'android', name: 'Android', note: 'phones and tablets', items: [['apk', 'Android app (.apk)']] },
];

/** The download cards; the client fills in the latest release's files (links to it until then). */
export function downloadsBox(repo: string, appUrl: string): string {
  const latest = `https://github.com/${repo}/releases/latest`;
  const item = ([k, label]: readonly [string, string]): string => `<li data-kind="${k}"><a href="${latest}">${label}</a><span class="dl-size"></span></li>`;
  const cards = PLATFORMS.map((p) => `<div class="dl-card" data-os="${p.os}"><h2 class="dl-os">${p.name}</h2><p class="dl-note">${p.note}</p><ul class="dl-list">${p.items.map(item).join('')}</ul></div>`).join('');
  return `<section class="downloads" data-repo="${escapeAttr(repo)}" aria-label="Downloads">
  <div class="dl-main" data-dl-main hidden><a class="cta cta-primary cta-big" data-dl-primary href="${latest}">Download</a><span class="dl-main-note" data-dl-primary-note></span></div>
  <p class="dl-status" data-dl-status>The latest release: <a href="${latest}">on GitHub</a>.</p>
  <div class="dl-grid">${cards}<div class="dl-card dl-web"><h2 class="dl-os">In the browser</h2><p class="dl-note">nothing to install</p><ul class="dl-list"><li><a href="${escapeAttr(appUrl)}">Open the web app</a></li>${item(['web', 'The web app, to host yourself (.zip)'])}${item(['wasm', 'The engine alone (WebAssembly)'])}</ul></div></div>
</section>`;
}
