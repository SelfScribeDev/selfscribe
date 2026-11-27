import { afterEach, describe, expect, it } from 'vitest';
import { getPlugin, registerPlugin } from 'selfscribe/client';
import { FIELDS_ATTR } from 'selfscribe-plugins/core';
import { FAILED_ATTR, hydratePage, pageSettings, READY_ATTR, registerCatalog, SETTINGS_ID } from '../src/hydrate.js';

/** A page as the command line writes it: the document's `set` values, then its HTML. */
function page(values: unknown, body: string): void {
  document.head.innerHTML = `<script type="application/json" id="${SETTINGS_ID}">${JSON.stringify(values)}</script>`;
  document.body.className = 'self-page self-base';
  document.body.innerHTML = `<main class="self-doc">${body}</main>`;
}

afterEach(() => {
  document.documentElement.removeAttribute(READY_ATTR);
  document.documentElement.removeAttribute(FAILED_ATTR);
  document.head.innerHTML = '';
  document.body.removeAttribute('style');
  document.body.innerHTML = '';
});

describe("the page's settings", () => {
  it('are the [name, value] pairs the command line wrote, and nothing else', () => {
    page({ values: [['currency', '€'], ['title', 'Q3'], ['bad'], [1, 'x']] }, '');
    expect(pageSettings(document)).toEqual([
      ['currency', '€'],
      ['title', 'Q3'],
    ]);
    document.head.innerHTML = `<script type="application/json" id="${SETTINGS_ID}">{not json</script>`;
    expect(pageSettings(document)).toEqual([]);
    document.head.innerHTML = '';
    expect(pageSettings(document)).toEqual([]);
  });
});

describe('drawing a page', () => {
  it('registers every catalog plugin, under the names it is written with too', () => {
    registerCatalog();
    for (const name of ['chart', 'music', 'mermaid', 'view', 'layout', 'grid']) expect(getPlugin(name), name).toBeTruthy();
  });

  it('draws the blocks, gives them the settings, and marks the page ready', async () => {
    const seen: string[] = [];
    registerPlugin({
      name: 'test-stamp',
      async hydrate(el) {
        await new Promise((r) => setTimeout(r, 10));
        seen.push(el.textContent ?? '');
        el.textContent = 'drawn';
      },
    });
    page({ values: [['currency', '€'], ['who', 'Ada']] }, '<pre data-self-plugin="test-stamp">one</pre><pre data-self-plugin="test-stamp">two</pre>');
    expect(document.documentElement.hasAttribute(READY_ATTR)).toBe(false);
    await expect(hydratePage(document)).resolves.toBe('done');
    expect(seen.sort()).toEqual(['one', 'two']);
    expect(document.querySelectorAll('[data-self-plugin="test-stamp"]')[0]?.textContent).toBe('drawn');
    expect(document.documentElement.getAttribute(READY_ATTR)).toBe('done');
    expect(document.documentElement.hasAttribute(FAILED_ATTR)).toBe(false);
    // `{{who}}` in a block shows the document's value; a view's money is in euros.
    expect(JSON.parse(document.querySelector('.self-doc')?.getAttribute(FIELDS_ATTR) ?? '{}')).toMatchObject({ who: 'Ada' });
    expect(document.body.style.getPropertyValue('--self-currency')).toContain('€');
  });

  it("gives a table a header row, so print repeats it on each page, and leaves plugins' tables alone", async () => {
    page({ values: [] }, '<table><tbody><tr><td>Kind</td></tr><tr><td>Books</td></tr></tbody></table><table><tr><td>one row</td></tr></table><div data-self-plugin="test-none"><table><tr><td>a</td></tr><tr><td>b</td></tr></table></div>');
    await hydratePage(document);
    const [first, single, plugin] = Array.from(document.querySelectorAll('table'));
    expect(first?.querySelector('thead')?.textContent).toBe('Kind');
    expect(first?.querySelector('tbody')?.textContent).toBe('Books');
    expect(single?.querySelector('thead')).toBeNull();
    expect(plugin?.querySelector('thead')).toBeNull();
  });

  it('names the plugins that failed, and is ready after its time limit when one never finishes', async () => {
    registerPlugin({
      name: 'test-broken',
      hydrate() {
        throw new Error('no');
      },
    });
    registerPlugin({ name: 'test-stuck', hydrate: () => new Promise<void>(() => undefined) });
    page({ values: [] }, '<pre data-self-plugin="test-broken">x</pre>');
    await expect(hydratePage(document)).resolves.toBe('done');
    expect(document.documentElement.getAttribute(FAILED_ATTR)).toBe('test-broken');

    document.documentElement.removeAttribute(READY_ATTR);
    page({ values: [] }, '<pre data-self-plugin="test-stuck">x</pre>');
    await expect(hydratePage(document, { timeout: 50 })).resolves.toBe('timeout');
    expect(document.documentElement.getAttribute(READY_ATTR)).toBe('timeout');
  });
});
