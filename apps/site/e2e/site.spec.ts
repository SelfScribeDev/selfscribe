import { expect, type Page, test } from '@playwright/test';
import { decodeShare } from '../src/shared/share.ts';

/** The playground preview's rendered HTML (inside its shadow root). */
function previewHtml(page: Page): Promise<string> {
  return page.locator('#pg-preview').evaluate((el) => el.shadowRoot?.querySelector('.self-preview')?.innerHTML ?? '');
}

// The engine runs in a worker as WebAssembly; `data-renders` on the playground and
// `data-state="rendered"` on a live example say a result has been applied.

async function typeAtEnd(page: Page, editor: ReturnType<Page['locator']>, text: string): Promise<void> {
  await editor.locator('.cm-content').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type(text);
}

test('playground renders a template, updates on typing, switches modes and shows the AST', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('playground.html');
  const main = page.locator('.pg');
  await expect(main).toHaveAttribute('data-renders', /\d+/);
  const preview = page.locator('#pg-preview');
  // It starts with a short document; the Markdown template with its sample body is next.
  await expect(page.locator('#pg-template')).toHaveValue('start');
  await expect(preview.locator('h1')).toHaveText('Try it here');
  await page.locator('#pg-template').selectOption('markdown');
  await expect(preview.locator('h1')).toHaveText('Release notes');
  await expect(preview.locator('table')).toBeVisible();
  await expect(page.locator('#pg-diag-summary')).toHaveText('No diagnostics');

  // Typing re-renders.
  await typeAtEnd(page, page.locator('.pg-editor'), '\n## Typed in Edge\n\nWith **bold** text.');
  await expect(preview.locator('h2', { hasText: 'Typed in Edge' })).toBeVisible();
  await expect(preview.locator('strong', { hasText: 'bold' })).toBeVisible();
  await expect(page.locator('#pg-template')).toHaveValue('');

  // Another template: its rules style the preview.
  await page.locator('#pg-template').selectOption('comments');
  await expect(preview.locator('p.critical')).toHaveText('Ship the parser before Friday');
  // The comments rulebook's `critical` (#b42318, templates/comments.self) on a light page.
  await expect(preview.locator('p.critical')).toHaveCSS('color', 'rgb(180, 35, 24)');

  // Diagnostics list: the workbook's `doc` target is unknown outside a workbook host.
  await page.locator('#pg-template').selectOption('workbook');
  await expect(page.locator('#pg-diag-summary')).toHaveText('1 warning');
  await expect(page.locator('#pg-diag-list')).toContainText("unknown target 'doc'");

  // A rule error shows up, and clicking it selects the line in the editor.
  await page.locator('#pg-template').selectOption('plain');
  await page.locator('.pg-editor .cm-content').click();
  await page.keyboard.press('Control+Home');
  await page.keyboard.press('End'); // end of "~~~ selfscribe"
  await page.keyboard.type('\nbogus line');
  await expect(page.locator('#pg-diag-list')).toContainText("unknown directive 'bogus'");
  await page.locator('#pg-diag-list .diag-jump').first().click();
  await expect(page.locator('.pg-editor .cm-activeLine')).toContainText('bogus line');

  // Modes (06 §1).
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await expect(page.locator('.pg-editor')).toBeHidden();
  await expect(preview).toBeVisible();
  await page.getByRole('button', { name: 'Source', exact: true }).click();
  await expect(page.locator('.pg-right')).toBeHidden();
  await page.locator('#pg-template').selectOption('markdown');
  await expect(page.locator('.pg-editor .cm-content')).toContainText('# Release notes');
  await page.getByRole('button', { name: 'Split', exact: true }).click();
  await expect(page.locator('.pg-editor')).toBeVisible();
  await expect(preview).toBeVisible();

  // AST JSON view (D52).
  await page.getByRole('tab', { name: 'AST JSON' }).click();
  await expect(page.locator('#pg-ast pre code')).toContainText('"kind": "element"');
  await expect(page.locator('#pg-ast pre code')).toContainText('"target": "h1"');
  await page.getByRole('tab', { name: 'Preview' }).click();
  await expect(preview).toBeVisible();
  expect(errors).toEqual([]);
});

test('a spec page Try-it block becomes an editor and its preview updates', async ({ page }) => {
  await page.goto('02-rules.html');
  const fig = page.locator('figure.codeblock[data-live]').first();
  await expect(fig.locator(':scope > pre')).toBeVisible();
  await expect(page.locator('figure.codeblock:not([data-live]) .cb-try')).toHaveCount(0);
  await fig.getByRole('button', { name: 'Try it' }).click();
  await expect(fig).toHaveAttribute('data-state', 'rendered');
  await expect(fig.locator(':scope > pre')).toBeHidden();
  const preview = fig.locator('.live-preview');
  // The example's rules plus the site's sample body.
  await expect(preview.locator('h1')).toHaveText('A heading');
  await expect(preview.locator('mark')).toHaveText('marked');
  await expect(preview.locator('p.critical')).toHaveText('Ship the parser before Friday');
  await expect(fig.locator('.live-diag-summary')).toHaveText('No diagnostics');

  await typeAtEnd(page, fig, '\n// ! Typed into a live example');
  await expect(preview.locator('p.critical', { hasText: 'Typed into a live example' })).toBeVisible();

  // Editing the rules changes the output too.
  await fig.locator('.cm-content').click();
  await page.keyboard.press('Control+Home');
  await page.keyboard.press('End');
  await page.keyboard.type('\nword  Selfscribe  -> kbd');
  await typeAtEnd(page, fig, '\nSelfscribe rules.');
  await expect(preview.locator('kbd')).toHaveText('Selfscribe');

  await fig.getByRole('button', { name: 'Close' }).click();
  await expect(fig.locator(':scope > pre')).toBeVisible();
  await expect(fig.locator('.live')).toHaveCount(0);
});

test('an example that illustrates an error says so', async ({ page }) => {
  await page.goto('05-workbook-project.html');
  const fig = page.locator('figure.codeblock[data-expect-errors]');
  await expect(fig).toHaveCount(1);
  await fig.getByRole('button', { name: 'Try it' }).click();
  await expect(fig).toHaveAttribute('data-state', 'rendered');
  await expect(fig.locator('.live-note')).toContainText('on purpose');
  await expect(fig.locator('.diag-list')).toContainText("remote imports are disabled: 'https://example.com/team.self'");
  // Its stand-in imports resolved: the comment rules from ../shared/comments.self apply.
  await expect(fig.locator('.live-preview p.critical')).toHaveText('From the shared comment rules');
});

test('a share URL round-trips the document', async ({ page, context }) => {
  await page.goto('playground.html');
  await expect(page.locator('.pg')).toHaveAttribute('data-renders', /\d+/);
  const marker = `Shared ${Date.now()} — ünïcödé`;
  await typeAtEnd(page, page.locator('.pg-editor'), `\n\n# ${marker}\n`);
  await expect(page.locator('#pg-preview h1', { hasText: marker })).toBeVisible();
  await page.locator('#pg-share').click();
  await expect(page).toHaveURL(/#s=[A-Za-z0-9_-]+$/);
  const url = page.url();
  // The fragment holds exactly the document: the template plus what was typed.
  const text = decodeShare(new URL(url).hash);
  expect(text).not.toBeNull();
  expect(text?.startsWith('~~~ selfscribe\nuse markdown')).toBe(true);
  expect(text?.endsWith(`\n\n# ${marker}\n`)).toBe(true);
  const rendered = await previewHtml(page);

  const other = await context.newPage();
  await other.goto(url);
  await expect(other.locator('.pg')).toHaveAttribute('data-renders', /\d+/);
  await expect(other.locator('#pg-preview h1', { hasText: marker })).toBeVisible();
  expect(await previewHtml(other)).toBe(rendered);
  await expect(other.locator('#pg-template')).toHaveValue('');

  // A broken fragment falls back to the default template with a notice.
  await other.goto(`${url.slice(0, url.indexOf('#'))}#s=@@`);
  await other.reload();
  await expect(other.locator('#pg-status')).toContainText('could not be read');
  await expect(other.locator('#pg-preview h1')).toHaveText('Try it here');
});

test('docs pages: theme toggle, copy button, cross-links, templates', async ({ page }) => {
  await page.goto('decisions.html');
  const html = page.locator('html');
  await page.locator('#theme-toggle').click();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await page.locator('#theme-toggle').click();
  await expect(html).toHaveAttribute('data-theme', 'light');

  // "D41" in prose links to the decision's anchor; "02 §4" to the spec section.
  await page.goto('02-rules.html');
  const xref = page.locator('a.xref', { hasText: 'D11' }).first();
  await expect(xref).toHaveAttribute('href', 'decisions.html#d11');
  await page.goto('01-kernel.html');
  await expect(page.locator('a.xref', { hasText: '02 §1' }).first()).toHaveAttribute('href', '02-rules.html#s1');

  await page.goto('templates.html');
  const samples = page.locator('.tpl-sample-out .preview-host');
  await expect(samples).toHaveCount(6);
  await expect(page.locator('[data-template="bbcode"] .tpl-sample-out').locator('strong')).toHaveText('Bold');
  const link = page.locator('[data-template="form"] a.btn-link');
  await link.click();
  await expect(page).toHaveURL(/playground\.html#s=/);
  await expect(page.locator('#pg-template')).toHaveValue('form');
  await expect(page.locator('#pg-preview label input[type="text"]')).toBeVisible();
});

test('the dictionary page: every category, live examples, links between entries', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('dictionary.html');
  await expect(page.locator('article.self-doc > h1')).toHaveText('Dictionary');
  await expect(page.locator('#cat-modifiers h2')).toHaveText('Rule options');
  const nest = page.locator('.dict-entry:has(#word-modifier-nest)');
  await expect(nest.locator('.dict-summary')).toContainText('More-indented');
  // The build-time rendering of its example: a nested list.
  await expect(nest.locator('.tpl-sample-out .preview-host').first()).toBeVisible();
  const nested = await nest.locator('.preview-host').first().evaluate((el) => el.shadowRoot?.querySelector('li ul li')?.textContent ?? '');
  expect(nested).toBe('Apples');
  // See-also links jump within the page; spec links go to the spec pages.
  await nest.locator('a.dict-see', { hasText: 'group' }).click();
  await expect(page).toHaveURL(/#word-modifier-group$/);
  await expect(nest.locator('.dict-spec a').first()).toHaveAttribute('href', '02-rules.html#s4');
  // Try it turns an example into a live editor.
  const fig = page.locator('.dict-entry:has(#word-where-inline) figure.codeblock[data-live]').first();
  await fig.getByRole('button', { name: 'Try it' }).click();
  await expect(fig).toHaveAttribute('data-state', 'rendered');
  await expect(fig.locator('.live-preview mark')).toHaveText('highlight');
  expect(errors).toEqual([]);
});

test('examples: a gallery of every document, and a page for each, hydrated with the plugins', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('examples.html');
  expect(await page.locator('.ex-card a.ex-card-open').count()).toBeGreaterThanOrEqual(28);
  // The featured examples first, then a part per category; the filters show one part at a time.
  await expect(page.locator('.ex-group').first()).toHaveAttribute('data-group', 'featured');
  await page.locator('.ex-filter[data-filter="rulebook"]').click();
  await expect(page.locator('a.ex-card-open[href="example-tour.html"]')).toBeHidden();
  await expect(page.locator('.ex-group[data-group="featured"]')).toBeHidden();
  await page.locator('.ex-filter[data-filter="syntax"]').click();
  await expect(page.locator('a.ex-card-open[href="example-tour.html"]')).toBeVisible();
  await page.locator('.ex-filter[data-filter="all"]').click();
  // The whole card opens the example's page.
  await page.locator('.ex-card', { has: page.locator('a.ex-card-open[href="example-tour.html"]') }).click();
  // The tour: its own rule classes inside its shadow root, maths typeset by the client plugin.
  const tour = page.locator('.ex-page .preview-host');
  await expect(tour).toHaveAttribute('data-hydrated', 'done');
  const inside = await tour.evaluate((el) => ({
    brand: el.shadowRoot?.querySelector('.tour-brand')?.textContent ?? null,
    math: el.shadowRoot?.querySelector('[data-self-plugin="math"]')?.getAttribute('data-self-hydrated') ?? null,
  }));
  expect(inside.brand).toBe('Selfscribe');
  expect(inside.math).toBe('done');
  // A Mermaid diagram becomes an SVG once it is near the viewport.
  await page.goto('example-design-doc.html');
  const design = page.locator('.ex-page .preview-host');
  await design.scrollIntoViewIfNeeded();
  await expect.poll(() => design.evaluate((el) => el.shadowRoot?.querySelector('pre.mermaid svg, .mermaid svg') !== null), { timeout: 20_000 }).toBe(true);
  // Each example's whole file is beside it, rules block and all.
  await page.goto('example-recipe.html');
  await expect(page.locator('.ex-source pre code').first()).toContainText('~~~ selfscribe');
  await expect(page.locator('.ex-source pre code').last()).toContainText('+++ card');
  expect(errors).toEqual([]);
});

test('the reader: paste a document, read it as its page, see its text, start over', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('read.html');
  const main = page.locator('.rd');
  await expect(main).toHaveAttribute('data-state', 'empty');
  await expect(page.locator('.rd-private')).toContainText('Nothing leaves your browser');
  const text = '~~~ selfscribe\nuse markdown\nset title Harbour notes\nword  NOTE:  -> strong.note  { color: rgb(194, 65, 12) }\n~~~\n# Tides\n\nNOTE: bring cash.\n\n![From the web](https://example.com/pixel.png)\n';
  await page.locator('#rd-paste').fill(text);
  await page.getByRole('button', { name: 'Read it' }).click();
  await expect(main).toHaveAttribute('data-state', 'open');
  // The page is the document: its rules, its title, and the plugins have run over it.
  const doc = page.locator('#rd-page');
  await expect(doc.locator('h1')).toHaveText('Tides');
  await expect(doc.locator('strong.note')).toHaveCSS('color', 'rgb(194, 65, 12)');
  await expect(page).toHaveTitle('Harbour notes');
  await expect(page.locator('#rd-name')).toHaveText('Harbour notes');
  await expect(doc).toHaveAttribute('data-drawn', 'done');
  // A picture from the web waits until it is asked for.
  await expect(page.locator('#rd-web')).toContainText('waits until you load it');
  await expect(doc.locator('img')).not.toHaveAttribute('src', /example\.com/);
  // The address holds the document, and so does the playground link.
  await expect(page).toHaveURL(/read\.html#s=[\w-]+$/);
  expect(decodeShare(new URL(page.url()).hash)).toBe(text);
  const edit = (await page.locator('#rd-edit').getAttribute('href')) ?? '';
  expect(decodeShare(edit.slice(edit.indexOf('#')))).toBe(text);
  // Its text, read only, and back to the page.
  await page.getByRole('button', { name: 'See its text' }).click();
  await expect(page.locator('#rd-source')).toBeVisible();
  await expect(doc).toBeHidden();
  await expect(page.locator('#rd-source pre code')).toContainText('set title Harbour notes');
  await page.getByRole('button', { name: 'See the page' }).click();
  await expect(doc.locator('h1')).toBeVisible();
  // A reload keeps it; Start over empties the page and the address.
  await page.reload();
  await expect(doc.locator('h1')).toHaveText('Tides');
  await page.getByRole('button', { name: 'Start over' }).click();
  await expect(main).toHaveAttribute('data-state', 'empty');
  await expect(page).not.toHaveURL(/#s=/);
  await expect(page).toHaveTitle('Read a document · Selfscribe');

  // A document dropped with its picture and its data file shows both.
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.items.add(new File(['~~~ selfscribe\nuse data\n~~~\n# The boat\n\n![A boat](boat.svg)\n\nview: ./trips.csv as table\n'], 'trip.self', { type: 'text/plain' }));
    data.items.add(new File(['<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><rect width="40" height="20" fill="teal"/></svg>'], 'boat.svg', { type: 'image/svg+xml' }));
    data.items.add(new File(['day,place\nMonday,Mill pond\n'], 'trips.csv', { type: 'text/csv' }));
    document.body.dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }));
  });
  await expect(doc.locator('h1')).toHaveText('The boat');
  await expect(doc.locator('img[alt="A boat"]')).toHaveAttribute('src', /^blob:/);
  await expect(doc.getByText('Mill pond')).toBeVisible();
  await expect(page.locator('#rd-notes')).toBeHidden();

  // A playground link opens here as a page.
  await page.goto('playground.html');
  await expect(page.locator('.pg')).toHaveAttribute('data-renders', /\d+/);
  await page.locator('#pg-read').click();
  await expect(page).toHaveURL(/read\.html#s=/);
  await expect(page.locator('#rd-page h1')).toHaveText('Try it here');
  expect(errors).toEqual([]);
});

test('the front page: the hero plays its tours, and editing one redraws its page', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('index.html');
  const out = (id: string) => page.locator(`#demo-${id} .demo-out .preview-host`);
  const count = (id: string) => out(id).evaluate((el) => el.shadowRoot?.querySelector('.self-progress-count')?.textContent ?? '');
  // Drawn at build time: the first tour's list and its progress before any script runs.
  await expect.poll(() => count('today')).toBe('3 of 5');
  // Left alone, nothing plays by itself (only the engine's timing appears).
  await page.waitForTimeout(4000);
  await expect(page.locator('[data-tours]')).not.toHaveAttribute('data-phase', 'playing');
  await expect(page.locator('.tour-cap')).toHaveCount(0);
  // A card plays its tour, with a caption.
  await page.getByRole('tab', { name: /Split the bills/ }).click();
  await expect(page.locator('#demo-bills')).toBeVisible();
  await expect(page.locator('#demo-today')).toBeHidden();
  await expect(page.locator('.tour-cap')).toContainText('1 of 4');
  // Back to the first: Skip goes to its end, a click in the text hands it over, a new task counts.
  await page.getByRole('tab', { name: /Today/ }).click();
  await page.getByRole('button', { name: 'Skip' }).click();
  await expect(page.locator('[data-tours]')).toHaveAttribute('data-phase', 'done');
  const editor = page.locator('#demo-today .demo-src .cm-content');
  await editor.click();
  await expect(page.locator('[data-tours]')).toHaveAttribute('data-phase', 'handed');
  await page.keyboard.press('Control+End');
  await page.keyboard.type('[] post the letters');
  await expect.poll(() => count('today')).toBe('3 of 6');
  // A box ticked on the page ticks its line.
  await out('today').locator('input[type=checkbox]').first().click();
  await expect(editor).toContainText('[x] call the dentist');
  await expect.poll(() => count('today')).toBe('4 of 6');
  // The gallery's cards open each example's own page.
  await expect(page.locator('.ex-card a.ex-card-open').first()).toHaveAttribute('href', /^example-[a-z-]+\.html$/);
  expect(errors).toEqual([]);
});

test('the front page: words slide from the text to the page', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('index.html');
  const demo = page.locator('[data-slide]');
  await demo.scrollIntoViewIfNeeded();
  const slider = demo.locator('input[type=range]');
  await expect(slider).toBeVisible();
  // At the start the text itself is there, to select.
  await expect(demo.locator('.slide-text')).toHaveCSS('opacity', '1');
  await slider.fill('500');
  await expect(demo.locator('.slide-words')).toHaveCSS('visibility', 'visible');
  expect(await demo.locator('.slide-words > span', { hasText: /^soup$/ }).count()).toBe(2);
  // At the end the page itself is there, with its own colours.
  await slider.fill('1000');
  await expect(demo.locator('.slide-words')).toHaveCSS('visibility', 'hidden');
  await expect(demo.locator('.slide-page p.warn')).toHaveCSS('background-color', 'rgb(194, 65, 12)');
  await expect(demo.getByRole('button')).toHaveText('Back');
});

test('a screenshot of the front page card opens as its document, there and in the reader', async ({ page }) => {
  await page.goto('index.html');
  const demo = page.locator('[data-shot]');
  await demo.scrollIntoViewIfNeeded();
  await expect(demo.locator('canvas[data-drawn]')).toBeVisible();
  const picture = (await demo.locator('[data-shot-card]').screenshot()).toString('base64');
  const paste = (b64: string) =>
    page.evaluate(async (s) => {
      const data = new DataTransfer();
      data.items.add(new File([await (await fetch(`data:image/png;base64,${s}`)).blob()], 'screenshot.png', { type: 'image/png' }));
      document.body.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data }));
    }, b64);
  await paste(picture);
  const source = (await page.locator('[data-shot-source]').textContent()) ?? '';
  expect(source).toContain('This line is hidden on the page');
  await expect(demo.locator('[data-shot-text]')).toHaveText(source, { useInnerText: false });
  await expect(demo.locator('[data-shot-more] a')).toHaveAttribute('href', /^playground\.html#.{40,}/);
  await page.goto('read.html');
  await paste(picture);
  await expect(page.locator('#rd-view')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('main')).toContainText('Lemon and thyme cake');
});

test('the front page: the text box takes a font made from the rules beside it', async ({ page }) => {
  await page.goto('index.html');
  const demo = page.locator('[data-fontbox]');
  await demo.scrollIntoViewIfNeeded();
  const box = demo.locator('.fontbox-text');
  await expect(box).toHaveCSS('font-family', /Rules Font/);
  const rules = demo.locator('.fontbox-rules');
  await rules.fill('word  soup  -> b  { #0000ff bold }');
  await expect(demo.locator('[data-fontbox-note]')).toHaveText(/^A new font, made here in/);
  await expect(box).toHaveCSS('font-family', /Fish soup \d+/);
  // A mistake says so, and the box keeps its font.
  await rules.fill('sentence  soup  -> b');
  await expect(demo.locator('[data-fontbox-note]')).toHaveText(/^Line 1: /);
  await expect(box).toHaveCSS('font-family', /Fish soup \d+/);
  await rules.fill('word  soup  -> b  { #0000ff bold }');
  const [saved] = await Promise.all([page.waitForEvent('download'), demo.locator('[data-fontbox-save]').click()]);
  expect(saved.suggestedFilename()).toBe('Fish soup.ttf');
});

test('the download page: a file the latest release lacks comes from the one before, and says so', async ({ page }) => {
  const file = (name: string) => ({ name, size: 5 * 1024 * 1024, browser_download_url: `https://example.test/${name}` });
  const latest = { tag_name: 'v2.0.0', name: 'Selfscribe v2.0.0', published_at: null, html_url: 'https://example.test/', draft: false, prerelease: false, assets: [file('Selfscribe_2.0.0_x64-setup.exe')] };
  const before = { ...latest, tag_name: 'v1.9.0', assets: [file('Selfscribe-1.9.0-android.apk')] };
  await page.route('https://api.github.com/**', (r) => r.fulfill({ json: r.request().url().includes('per_page') ? [latest, before] : latest }));
  await page.goto('download.html');
  await expect(page.locator('li[data-kind=setup] .dl-size')).toHaveText('5.0 MB');
  await expect(page.locator('li[data-kind=apk] .dl-size')).toHaveText('v1.9.0 · 5.0 MB');
  await expect(page.locator('li[data-kind=apk] a')).toHaveAttribute('href', 'https://example.test/Selfscribe-1.9.0-android.apk');
  // Nothing has it: the link goes.
  await expect(page.locator('li[data-kind=rpm]')).toBeHidden();
});
