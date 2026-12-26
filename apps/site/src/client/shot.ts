// The front page's card that a screenshot carries (src/build/wonder.ts), and the reading of
// pictures, which the reader page uses too. Nothing leaves the browser.

import { drawPaper, openDocument, paperCell, PaperReader, putPaper, sealDocument } from 'selfscribe/paper';
import { encodeShare } from '../shared/share.ts';

/** Larger than any screen: a photo, which would take long to look through. */
const PIXELS = 24_000_000;

let reader = new PaperReader();

/** What a picture carries: a document, some of one (from 0 to 1), or null for nothing. */
export async function readPicture(picture: Blob): Promise<{ name: string; text: string } | number | null> {
  // The numbers as they are in the file: a screen's colour profile would move them.
  const bitmap = await createImageBitmap(picture, { colorSpaceConversion: 'none' }).catch(() => null);
  if (!bitmap || bitmap.width * bitmap.height > PIXELS) return null;
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  if (!g) return null;
  g.drawImage(bitmap, 0, 0);
  const got = reader.add(g.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
  if (!got.found) return null;
  if (!got.bytes) return got.part;
  reader = new PaperReader();
  return openDocument(got.bytes);
}

/** The pictures of a paste or a drop. */
export function picturesIn(data: DataTransfer | null): File[] {
  return Array.from(data?.files ?? []).filter((f) => f.type.startsWith('image/'));
}

export async function startShot(root: HTMLElement): Promise<void> {
  const part = <T extends HTMLElement>(name: string): T => root.querySelector<T>(`[data-shot-${name}]`) as T;
  const card = part('card');
  const zone = part('in');
  const say = part('say');
  const text = part('text');
  const more = part('more');
  const source = root.parentElement?.querySelector('[data-shot-source]')?.textContent ?? '';
  const bytes = await sealDocument('cake.self', source);
  const layer = document.createElement('canvas');
  layer.className = 'shot-paper';
  layer.setAttribute('aria-hidden', 'true');
  card.append(layer);
  const show = part('show');
  const draw = (): void => {
    const ratio = window.devicePixelRatio || 1;
    const cell = paperCell(ratio);
    const drawn = drawPaper(bytes, card.clientWidth / cell, card.clientHeight / cell);
    // Shown on request: the same layer, no longer see-through.
    if (show.getAttribute('aria-pressed') === 'true') for (let i = 3; i < drawn.data.length; i += 4) drawn.data[i] = 225;
    putPaper(layer, drawn, ratio);
    layer.dataset['drawn'] = '';
  };
  draw();
  new ResizeObserver(draw).observe(card);
  show.addEventListener('click', () => {
    const on = show.getAttribute('aria-pressed') !== 'true';
    show.setAttribute('aria-pressed', String(on));
    show.textContent = on ? 'Hide it again' : 'Show what is hidden';
    draw();
  });

  const ask = 'Take a screenshot of the card, or of this whole window. Paste it here, drop it here, or choose it.';
  say.textContent = ask;
  part('do').hidden = false;
  const look = async (files: readonly Blob[]): Promise<void> => {
    if (files.length === 0) return;
    say.textContent = 'Reading the picture…';
    // The words show before the reading takes the page's time.
    await new Promise((done) => setTimeout(done, 30));
    const started = performance.now();
    for (const f of files) {
      const got = await readPicture(f);
      if (got && typeof got === 'object') {
        say.textContent = `Read from the picture alone, in ${Math.max(1, Math.round(performance.now() - started))} ms:`;
        text.textContent = got.text;
        text.hidden = false;
        more.hidden = false;
        more.querySelector('a')?.setAttribute('href', `playground.html#${encodeShare(got.text)}`);
        return;
      }
      say.textContent = typeof got === 'number' ? `This picture shows ${Math.floor(got * 100)}% of the document. Take in more of the card.` : `No document found in that picture. ${ask}`;
    }
  };
  document.addEventListener('paste', (e) => {
    if (e.target instanceof Element && e.target.closest('input, textarea, [contenteditable]')) return;
    const files = picturesIn(e.clipboardData);
    if (files.length === 0) return;
    e.preventDefault();
    void look(files);
  });
  root.addEventListener('dragover', (e) => {
    if (!e.dataTransfer?.types.includes('Files')) return;
    e.preventDefault();
    zone.classList.add('is-over');
  });
  root.addEventListener('dragleave', () => zone.classList.remove('is-over'));
  root.addEventListener('drop', (e) => {
    zone.classList.remove('is-over');
    if (!e.dataTransfer?.files.length) return;
    e.preventDefault();
    void look(picturesIn(e.dataTransfer));
  });
  const input = zone.querySelector<HTMLInputElement>('input[type=file]');
  part('pick').addEventListener('click', () => input?.click());
  input?.addEventListener('change', () => {
    void look(Array.from(input.files ?? []));
    input.value = '';
  });
}
