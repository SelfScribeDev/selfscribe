// The rules block's colour popover (v1.7, D129): a colour square, hue and transparency
// sliders, a hex field, the document's own palette, and, on a palette entry, its dark-page
// shade. Every change is written straight back into the text; the text stays the truth, and a
// drag is one undo step (the edits share a user event and arrive within CodeMirror's group
// delay). The popover lives on the page body, so it styles itself with the app's tokens.

import { hsvToRgb, parseColour, rgbToHsv, toHexString, type Hsva } from './colour.js';

export interface PickerSwatch {
  /** What a click writes (`var(--accent)` or a hex). */
  insert: string;
  /** The colour shown. */
  colour: string;
  title: string;
}

export interface PickerOptions {
  value: string;
  /** Called with the new text on every change. */
  onPick: (text: string) => void;
  /** The document's palette, offered as one-click colours. */
  swatches?: readonly PickerSwatch[];
  /** An extra action at the foot (for a palette entry: its dark shade). */
  action?: { label: string; run: () => void };
  onClose?: () => void;
}

const STYLE_ID = 'self-picker-style';

const CSS = `
.self-picker{position:fixed;z-index:1000;width:232px;padding:10px;border-radius:12px;background:var(--ui-bg-elevated,#fff);color:var(--ui-fg,#222);border:1px solid var(--ui-border,#ddd);box-shadow:0 12px 32px -8px rgba(0,0,0,.35);font:12px/1.3 var(--font-ui,system-ui,sans-serif);display:grid;gap:9px}
.self-picker-sv{position:relative;height:132px;border-radius:8px;cursor:crosshair;touch-action:none;background:linear-gradient(to top,#000,transparent),linear-gradient(to right,#fff,var(--hue))}
.self-picker-dot{position:absolute;width:12px;height:12px;margin:-6px 0 0 -6px;border-radius:50%;border:2px solid #fff;box-shadow:0 0 0 1px rgba(0,0,0,.4);pointer-events:none}
.self-picker input[type=range]{width:100%;height:12px;margin:0;border-radius:6px;appearance:none;-webkit-appearance:none;cursor:pointer}
.self-picker input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:14px;height:14px;border-radius:50%;background:#fff;border:1px solid rgba(0,0,0,.35);box-shadow:0 1px 2px rgba(0,0,0,.3)}
.self-picker input[type=range]::-moz-range-thumb{width:14px;height:14px;border-radius:50%;background:#fff;border:1px solid rgba(0,0,0,.35)}
.self-picker-hue{background:linear-gradient(to right,red,#ff0,lime,cyan,blue,#f0f,red)}
.self-picker-alpha{background:linear-gradient(to right,transparent,var(--solid)),repeating-conic-gradient(#ccc 0 25%,#fff 0 50%) 0 0/8px 8px}
.self-picker-row{display:flex;align-items:center;gap:8px}
.self-picker-now{flex:none;width:28px;height:28px;border-radius:7px;background:linear-gradient(var(--now),var(--now)),repeating-conic-gradient(#ccc 0 25%,#fff 0 50%) 0 0/8px 8px;box-shadow:inset 0 0 0 1px rgba(0,0,0,.15)}
.self-picker-hex{flex:1;min-width:0;height:28px;padding:0 8px;border-radius:7px;border:1px solid var(--ui-border,#ccc);background:var(--ui-bg-sunken,#f6f6f6);color:inherit;font:12px var(--font-mono,ui-monospace,monospace)}
.self-picker-swatches{display:flex;flex-wrap:wrap;gap:5px}
.self-picker-swatches button{width:20px;height:20px;padding:0;border-radius:6px;border:0;cursor:pointer;background:var(--c);box-shadow:inset 0 0 0 1px rgba(0,0,0,.18)}
.self-picker-swatches button:hover,.self-picker-swatches button:focus-visible{outline:2px solid var(--ui-accent,#2f6feb);outline-offset:1px}
.self-picker-label{color:var(--ui-fg-muted,#666);font-size:11px}
.self-picker-action{height:28px;border-radius:7px;border:1px solid var(--ui-border,#ccc);background:var(--ui-bg-sunken,#f6f6f6);color:inherit;font:inherit;cursor:pointer}
.self-picker-action:hover{background:var(--ui-bg-hover,#eee)}
`;

function ensureStyle(doc: Document): void {
  if (doc.getElementById(STYLE_ID)) return;
  const s = doc.createElement('style');
  s.id = STYLE_ID;
  s.textContent = CSS;
  doc.head.appendChild(s);
}

let current: { close: () => void } | null = null;

/** Closes the open popover, if any. */
export function closeColourPicker(): void {
  current?.close();
}

/** Opens the popover under `anchor`. Returns a function that closes it. */
export function openColourPicker(anchor: HTMLElement, opts: PickerOptions): () => void {
  current?.close();
  const doc = anchor.ownerDocument;
  ensureStyle(doc);
  const start = parseColour(opts.value) ?? { r: 0, g: 0, b: 0, a: 1 };
  let hsv: Hsva = rgbToHsv(start);

  const el = (tag: string, cls: string, attrs: Record<string, string> = {}): HTMLElement => {
    const e = doc.createElement(tag);
    e.className = cls;
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    return e;
  };
  const root = el('div', 'self-picker', { role: 'dialog', 'aria-label': 'Choose a colour' });
  const sv = el('div', 'self-picker-sv', { 'aria-label': 'Saturation and brightness' });
  const dot = el('span', 'self-picker-dot');
  sv.appendChild(dot);
  const hue = el('input', 'self-picker-hue', { type: 'range', min: '0', max: '360', step: '1', 'aria-label': 'Hue' }) as HTMLInputElement;
  const alpha = el('input', 'self-picker-alpha', { type: 'range', min: '0', max: '100', step: '1', 'aria-label': 'Opacity' }) as HTMLInputElement;
  const row = el('div', 'self-picker-row');
  const now = el('span', 'self-picker-now');
  const hex = el('input', 'self-picker-hex', { type: 'text', spellcheck: 'false', 'aria-label': 'Colour as hex' }) as HTMLInputElement;
  row.append(now, hex);
  root.append(sv, hue, alpha, row);

  if (opts.swatches && opts.swatches.length > 0) {
    root.appendChild(Object.assign(el('span', 'self-picker-label'), { textContent: 'This document’s colours' }));
    const sw = el('div', 'self-picker-swatches');
    for (const s of opts.swatches) {
      const b = el('button', '', { type: 'button', title: s.title, 'aria-label': s.title }) as HTMLButtonElement;
      b.style.setProperty('--c', s.colour);
      b.addEventListener('click', () => {
        opts.onPick(s.insert);
        close();
      });
      sw.appendChild(b);
    }
    root.appendChild(sw);
  }
  if (opts.action) {
    const a = opts.action;
    const b = el('button', 'self-picker-action', { type: 'button' }) as HTMLButtonElement;
    b.textContent = a.label;
    b.addEventListener('click', () => {
      a.run();
      close();
    });
    root.appendChild(b);
  }

  const paint = (): void => {
    const rgb = hsvToRgb(hsv);
    const solid = toHexString({ ...rgb, a: 1 });
    root.style.setProperty('--hue', `hsl(${hsv.h} 100% 50%)`);
    root.style.setProperty('--solid', solid);
    root.style.setProperty('--now', toHexString(rgb));
    dot.style.left = `${hsv.s * 100}%`;
    dot.style.top = `${(1 - hsv.v) * 100}%`;
    hue.value = String(Math.round(hsv.h));
    alpha.value = String(Math.round(hsv.a * 100));
    if (doc.activeElement !== hex) hex.value = toHexString(rgb);
  };
  const emit = (): void => {
    paint();
    opts.onPick(toHexString(hsvToRgb(hsv)));
  };

  const fromPointer = (e: PointerEvent): void => {
    const r = sv.getBoundingClientRect();
    hsv = { ...hsv, s: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), v: 1 - Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
    emit();
  };
  sv.addEventListener('pointerdown', (e) => {
    sv.setPointerCapture(e.pointerId);
    fromPointer(e);
  });
  sv.addEventListener('pointermove', (e) => {
    if (sv.hasPointerCapture(e.pointerId)) fromPointer(e);
  });
  hue.addEventListener('input', () => {
    hsv = { ...hsv, h: Number(hue.value) };
    emit();
  });
  alpha.addEventListener('input', () => {
    hsv = { ...hsv, a: Number(alpha.value) / 100 };
    emit();
  });
  hex.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const c = parseColour(hex.value);
      if (c) {
        hsv = rgbToHsv(c);
        emit();
      }
      e.preventDefault();
    }
  });
  hex.addEventListener('change', () => {
    const c = parseColour(hex.value);
    if (c) {
      hsv = rgbToHsv(c);
      emit();
    }
  });

  // Placement: below the anchor, kept inside the window.
  doc.body.appendChild(root);
  const a = anchor.getBoundingClientRect();
  const w = root.offsetWidth;
  const h = root.offsetHeight;
  const vw = doc.documentElement.clientWidth;
  const vh = doc.documentElement.clientHeight;
  root.style.left = `${Math.max(8, Math.min(vw - w - 8, a.left - 12))}px`;
  root.style.top = `${a.bottom + 6 + h > vh - 8 ? Math.max(8, a.top - h - 6) : a.bottom + 6}px`;
  paint();

  const onDown = (e: PointerEvent): void => {
    if (!root.contains(e.target as Node)) close();
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  };
  doc.addEventListener('pointerdown', onDown, true);
  doc.addEventListener('keydown', onKey, true);
  let open = true;
  function close(): void {
    if (!open) return;
    open = false;
    doc.removeEventListener('pointerdown', onDown, true);
    doc.removeEventListener('keydown', onKey, true);
    root.remove();
    if (current?.close === close) current = null;
    opts.onClose?.();
  }
  current = { close };
  hex.focus({ preventScroll: true });
  hex.select();
  return close;
}
