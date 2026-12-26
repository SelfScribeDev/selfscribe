// The fonts page (src/build/fonts-page.ts): the log typed on one side and drawn on the other, a
// card for every drawing, and a font made from rules. The drawings themselves need none of this:
// they are fonts, and show without a script.

import { playOf } from 'selfscribe-font/play';
import type { Marks } from 'selfscribe-font';
import './docs.ts';
import { HANDS_CSS, playIn } from './drawn.ts';
import { engineRuns, parseExample } from './engine.ts';
import { LOG_CSS } from '../shared/fonts-log.ts';

const all = <T extends Element>(q: string, from: ParentNode = document): T[] => [...from.querySelectorAll<T>(q)];
const fontbox = (): Promise<typeof import('./fontbox.ts')> => import('./fontbox.ts');

// ---------------------------------------------------------------- the cards

for (const card of all<HTMLElement>('.fd')) {
  const name = card.dataset['drawing'] ?? '';
  const drawn = card.querySelector<HTMLElement>('.fd-draw');
  const input = card.querySelector<HTMLInputElement>('.fd-text');
  const save = card.querySelector<HTMLButtonElement>('[data-save-drawing]');
  if (!drawn || !input) continue;
  input.addEventListener('input', () => (drawn.textContent = input.value));
  playIn(drawn, () => ({
    name,
    text: drawn.textContent ?? '',
    el: () => drawn,
    write: (text) => {
      drawn.textContent = text;
      input.value = text;
    },
  }));
  if (!save || !engineRuns) continue;
  save.hidden = false;
  save.addEventListener('click', async () => {
    save.disabled = true;
    try {
      const m = await fontbox();
      m.saveFont(await m.drawingFont(name), `Selfscribe-${name}.ttf`);
      save.textContent = 'Saved. Open it to install it';
    } catch (e) {
      save.textContent = e instanceof Error ? e.message : String(e);
    } finally {
      save.disabled = false;
    }
  });
}

// ---------------------------------------------------------------- the log

/** A drawing as it is typed: `{bar 70%}`. The page shows them in the order they are typed. */
const TYPED = new RegExp(`\\{(${all<HTMLElement>('.fd').map((c) => c.dataset['drawing']).join('|')}) ([^{}\\n]+)\\}`, 'g');

const log = document.querySelector<HTMLElement>('[data-log]');
const source = log?.querySelector<HTMLTextAreaElement>('.ft-src');
const host = log?.querySelector<HTMLElement>('.preview-host');
const root = host?.shadowRoot;
const page = root?.querySelector<HTMLElement>('.self-preview');
if (source && host && root && page && engineRuns) {
  const spans = (): HTMLElement[] => all<HTMLElement>('span', page).filter((s) => getComputedStyle(s).getPropertyValue('--draw').trim() !== '');
  const body = (): number => source.value.indexOf('\n~~~\n') + 5;
  const typed = (): RegExpMatchArray[] => [...source.value.matchAll(TYPED)].filter((m) => (m.index ?? 0) >= body());

  // The rules' own CSS, in a sheet this script keeps up to date.
  const css = root.querySelector('style') ?? root.insertBefore(document.createElement('style'), root.firstChild);
  const hands = document.createElement('style');
  hands.textContent = HANDS_CSS;
  root.append(hands);
  const mark = (): void => {
    for (const s of spans()) {
      const how = playOf(getComputedStyle(s).getPropertyValue('--draw').trim());
      if (how) s.dataset['play'] = how;
    }
  };
  mark();

  let asked = 0;
  let shown = 0;
  const draw = async (): Promise<void> => {
    const mine = ++asked;
    const r = await parseExample(source.value);
    // Answers may cross: only a newer one than what is shown counts.
    if (mine <= shown) return;
    shown = mine;
    css.textContent = r.css + LOG_CSS;
    page.innerHTML = r.blocks.map((b) => b.html).join('\n');
    mark();
  };
  source.addEventListener('input', () => void draw());

  playIn(host, (e) => {
    const el = e.composedPath().find((x): x is HTMLElement => x instanceof HTMLElement && x.dataset['play'] !== undefined);
    if (!el) return null;
    const n = spans().indexOf(el);
    const m = typed()[n];
    if (!m || m[2] !== el.textContent) return null;
    const at = (m.index ?? 0) + (m[1] as string).length + 2;
    let length = (m[2] as string).length;
    return {
      name: m[1] as string,
      text: m[2] as string,
      el: () => spans()[n] ?? null,
      write: (text) => {
        // Shown at once; the engine's own page follows.
        const now = spans()[n];
        if (now) now.textContent = text;
        source.setRangeText(text, at, at + length);
        length = text.length;
        void draw();
      },
    };
  });
}

// ---------------------------------------------------------------- a font of your own

const make = document.querySelector<HTMLElement>('[data-make]');
const rules = make?.querySelector<HTMLTextAreaElement>('.fontbox-rules');
const text = make?.querySelector<HTMLTextAreaElement>('.fontbox-text');
const note = make?.querySelector<HTMLElement>('[data-make-note]');
const save = make?.querySelector<HTMLButtonElement>('[data-make-save]');
const copy = make?.querySelector<HTMLButtonElement>('[data-make-css]');
const file = make?.querySelector<HTMLInputElement>('[data-make-file]');
const shorter = make?.querySelector<HTMLLabelElement>('[data-make-length]');
if (make && rules && text && note && save && copy && file && engineRuns) {
  const FAMILY = 'My rules';
  const picked = (name: string): string => make.querySelector<HTMLInputElement>(`input[name="${name}"]:checked`)?.value ?? '';
  let own: Uint8Array[] | null = null;
  let made: Uint8Array | null = null;
  let wait = 0;
  let last = 'sans';

  const again = async (): Promise<void> => {
    const m = await fontbox();
    const letters = picked('fm-letters');
    const font = await m.refont(rules.value, text, { family: FAMILY, marks: picked('fm-marks') as Marks, letters: letters === 'own' && own ? own : letters === 'own' ? 'sans' : (letters as 'mono' | 'sans' | 'serif'), length: true }, note);
    if (!font) return;
    if (shorter) shorter.hidden = !font.slider;
    made = font.bytes;
    save.disabled = copy.disabled = false;
  };
  const take = async (list: FileList | null | undefined): Promise<void> => {
    if (!list?.length) return;
    try {
      const files = await Promise.all([...list].map(async (f) => new Uint8Array(await f.arrayBuffer())));
      const facts = await (await fontbox()).readOwn(files);
      own = files;
      const radio = make.querySelector<HTMLInputElement>('input[value="own"]');
      if (radio) radio.checked = true;
      const label = radio?.nextElementSibling;
      if (label) label.textContent = `${facts.family}…`;
      last = 'own';
      await again();
    } catch (e) {
      note.textContent = e instanceof Error ? e.message : String(e);
      note.classList.add('is-problem');
    }
  };

  rules.addEventListener('input', () => {
    clearTimeout(wait);
    wait = window.setTimeout(() => void again(), 200);
  });
  make.addEventListener('change', (e) => {
    const t = e.target;
    if (!(t instanceof HTMLInputElement) || t.type !== 'radio') return;
    if (t.value === 'own' && !own) {
      // Nothing chosen yet: the choice stays where it was until a file is.
      const back = make.querySelector<HTMLInputElement>(`input[name="fm-letters"][value="${last}"]`);
      if (back) back.checked = true;
      file.click();
      return;
    }
    if (t.name === 'fm-letters') last = t.value;
    void again();
  });
  // A second click on the own font chooses another.
  make.querySelector('input[value="own"]')?.addEventListener('click', () => {
    if (own && last === 'own') file.click();
  });
  file.addEventListener('change', () => {
    void take(file.files).then(() => (file.value = ''));
  });
  make.addEventListener('dragover', (e) => {
    if (e.dataTransfer?.types.includes('Files')) e.preventDefault();
  });
  make.addEventListener('drop', (e) => {
    if (!e.dataTransfer?.files.length) return;
    e.preventDefault();
    void take(e.dataTransfer.files);
  });
  save.addEventListener('click', () => void fontbox().then((m) => made && m.saveFont(made, 'My-rules.ttf')));
  copy.addEventListener('click', async () => {
    const { fontCss } = await import('selfscribe-font');
    try {
      await navigator.clipboard.writeText(fontCss(FAMILY, 'My-rules.ttf', true));
      copy.textContent = 'Copied';
    } catch {
      copy.textContent = 'Could not copy';
    }
    setTimeout(() => (copy.textContent = 'Copy its CSS'), 2500);
  });

  shorter?.addEventListener('input', (e) => (text.style.fontVariationSettings = `"SHRT" ${(e.target as HTMLInputElement).value}`));

  // The first font is made when the box comes near.
  const near = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      near.disconnect();
      void again();
    },
    { rootMargin: '700px' },
  );
  near.observe(make);
} else if (rules) {
  rules.readOnly = true;
}
