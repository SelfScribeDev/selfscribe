// The floating selection toolbar: one button per inline format of the document (format.ts),
// shown above a non-empty selection once the pointer is released. Formats that need a value
// (a link's URL, a BBCode colour) turn the toolbar into a small form. Everything it does is a
// plain text edit, so undo, collaboration and the rules stay the single source of truth.

import { type EditorState, type Extension, StateEffect, StateField } from '@codemirror/state';
import { EditorView, type Tooltip, type TooltipView, ViewPlugin, type ViewUpdate, keymap, showTooltip } from '@codemirror/view';
import { type InlineFormat, applyFormat, formatsOf, isFormatActive, paletteColour, textColour } from './format.js';
import { iconElement } from './icons.js';
import { inRulesBlock } from './rulesblock.js';

/** Opens the toolbar's value form for a format id (or closes it with null). */
export const formatPromptEffect = StateEffect.define<number | null>();
const dragEffect = StateEffect.define<boolean>();
const focusEffect = StateEffect.define<boolean>();

interface ToolbarState {
  dragging: boolean;
  focused: boolean;
  prompt: number | null;
}

const toolbarState = StateField.define<ToolbarState>({
  create: () => ({ dragging: false, focused: false, prompt: null }),
  update(v, tr) {
    let next = v;
    for (const e of tr.effects) {
      if (e.is(dragEffect) && e.value !== next.dragging) next = { ...next, dragging: e.value };
      else if (e.is(focusEffect) && e.value !== next.focused) next = { ...next, focused: e.value };
      else if (e.is(formatPromptEffect) && e.value !== next.prompt) next = { ...next, prompt: e.value };
    }
    // Moving the selection elsewhere closes the form.
    if (next.prompt !== null && tr.selection && !tr.effects.some((e) => e.is(formatPromptEffect))) next = { ...next, prompt: null };
    return next;
  },
});

/** Whether the toolbar would show in `state` (for tests). */
export function toolbarVisible(state: EditorState): boolean {
  const s = state.field(toolbarState, false);
  if (!s) return false;
  const sel = state.selection.main;
  if (s.prompt !== null) return true;
  if (!s.focused || s.dragging || sel.empty || state.selection.ranges.length > 1) return false;
  if (inRulesBlock(state, sel.from) || inRulesBlock(state, sel.to)) return false;
  return formatsOf(state).length > 0;
}

const createToolbar = (view: EditorView): TooltipView => new ToolbarView(view);

const toolbarTooltip = StateField.define<Tooltip | null>({
  create: () => null,
  update(tip, tr) {
    if (!toolbarVisible(tr.state)) return null;
    const pos = tr.state.selection.main.from;
    if (tip && tip.pos === pos) return tip;
    return { pos, above: true, strictSide: false, arrow: false, create: createToolbar };
  },
  provide: (f) => showTooltip.from(f),
});

const MOD = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+';

/** Display form of a CodeMirror key name (`Mod-b` becomes `Ctrl+B`). */
export function keyLabel(key: string): string {
  return key.replace(/^Mod-/, MOD).replace(/-(\w)$/, (_m, c: string) => `+${c.toUpperCase()}`).replace(/\+\+/, '+');
}

class ToolbarView implements TooltipView {
  dom: HTMLElement;
  private formats: InlineFormat[] = [];
  private buttons = new Map<number, HTMLButtonElement>();
  private promptFor: InlineFormat | null = null;

  constructor(readonly view: EditorView) {
    const doc = view.dom.ownerDocument;
    this.dom = doc.createElement('div');
    this.dom.className = 'self-toolbar self-float';
    this.dom.setAttribute('role', 'toolbar');
    this.dom.setAttribute('aria-label', 'Formatting');
    // Keep the editor's selection and focus when pressing buttons.
    this.dom.addEventListener('mousedown', (e) => {
      if (!(e.target instanceof HTMLInputElement)) e.preventDefault();
    });
    // Keyboard: arrows move between buttons, Escape goes back to the text.
    this.dom.addEventListener('keydown', (e) => {
      if (this.promptFor || !(e.target instanceof HTMLButtonElement)) return;
      const buttons = [...this.dom.querySelectorAll<HTMLButtonElement>('.self-tb-btn')];
      const i = buttons.indexOf(e.target);
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        buttons[(i + (e.key === 'ArrowRight' ? 1 : buttons.length - 1)) % buttons.length]?.focus();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        this.view.focus();
      }
    });
    this.render();
  }

  mount(): void {
    const prompt = this.view.state.field(toolbarState).prompt;
    if (prompt !== null) this.openPrompt(prompt);
  }

  update(u: ViewUpdate): void {
    const prompt = u.state.field(toolbarState).prompt;
    if (prompt !== null && this.promptFor?.id !== prompt) {
      this.openPrompt(prompt);
      return;
    }
    if (prompt === null && this.promptFor) this.closePrompt(false);
    if (formatsOf(u.state) !== this.formats) this.render();
    else if (u.selectionSet || u.docChanged || u.transactions.length > 0) this.refresh();
  }

  private render(): void {
    if (this.promptFor) return;
    const doc = this.dom.ownerDocument;
    this.formats = formatsOf(this.view.state);
    this.buttons.clear();
    this.dom.replaceChildren();
    let custom = false;
    for (const f of this.formats) {
      const b = doc.createElement('button');
      b.type = 'button';
      b.className = 'self-tb-btn';
      b.dataset.format = String(f.id);
      b.dataset.target = f.rule.target;
      const shortcut = f.key ? ` (${keyLabel(f.key)})` : '';
      b.setAttribute('aria-label', `${f.label}${shortcut}`);
      b.title = `${f.label}${shortcut}  ${f.pattern}`;
      const isCustom = f.icon === null || f.colour !== null || f.rule.classes.length > 0;
      if (isCustom && !custom && this.buttons.size > 0) {
        const sep = doc.createElement('span');
        sep.className = 'self-tb-sep';
        this.dom.appendChild(sep);
      }
      if (isCustom) custom = true;
      if (f.icon && !isCustom) {
        b.appendChild(iconElement(doc, f.icon));
      } else {
        b.classList.add('self-tb-text');
        if (f.colour) {
          const dot = doc.createElement('span');
          dot.className = 'self-tb-dot';
          dot.style.background = paletteColour(f.colour, this.view.state);
          b.appendChild(dot);
          const text = textColour(f.rule);
          if (text) b.style.setProperty('--self-tb-colour', paletteColour(text, this.view.state));
        } else if (f.icon) {
          b.appendChild(iconElement(doc, f.icon, 14));
        }
        const label = doc.createElement('span');
        label.textContent = f.label;
        b.appendChild(label);
      }
      b.addEventListener('click', () => this.activate(f));
      this.buttons.set(f.id, b);
      this.dom.appendChild(b);
    }
    this.refresh();
  }

  private refresh(): void {
    for (const f of this.formats) {
      const b = this.buttons.get(f.id);
      if (b) b.setAttribute('aria-pressed', String(isFormatActive(this.view.state, f)));
    }
  }

  private activate(f: InlineFormat): void {
    const active = isFormatActive(this.view.state, f);
    if (f.params.length > 0 && !active) {
      this.view.dispatch({ effects: formatPromptEffect.of(f.id) });
      return;
    }
    applyFormat(this.view, f);
    this.view.focus();
  }

  private openPrompt(id: number): void {
    const f = formatsOf(this.view.state).find((x) => x.id === id);
    if (!f) return;
    this.promptFor = f;
    const doc = this.dom.ownerDocument;
    const form = doc.createElement('form');
    form.className = 'self-tb-prompt';
    const inputs: [number, HTMLInputElement][] = [];
    for (const p of f.params) {
      const label = doc.createElement('label');
      const name = doc.createElement('span');
      name.textContent = p.label;
      const input = doc.createElement('input');
      input.type = 'text';
      input.placeholder = p.placeholder;
      input.setAttribute('aria-label', `${f.label}: ${p.label}`);
      input.spellcheck = false;
      label.append(name, input);
      form.appendChild(label);
      inputs.push([p.slot, input]);
    }
    const ok = doc.createElement('button');
    ok.type = 'submit';
    ok.className = 'self-tb-btn';
    ok.setAttribute('aria-label', `Apply ${f.label}`);
    ok.appendChild(iconElement(doc, 'check'));
    const cancel = doc.createElement('button');
    cancel.type = 'button';
    cancel.className = 'self-tb-btn';
    cancel.setAttribute('aria-label', 'Cancel');
    cancel.appendChild(iconElement(doc, 'x'));
    form.append(ok, cancel);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const params: Record<number, string> = {};
      for (const [slot, input] of inputs) params[slot] = input.value.trim();
      this.promptFor = null;
      // The buttons come back with the update below (the formats themselves have not changed,
      // so nothing else would draw them again).
      this.dom.classList.remove('self-toolbar-prompting');
      this.formats = [];
      this.view.dispatch({ effects: formatPromptEffect.of(null) });
      applyFormat(this.view, f, params);
      this.view.focus();
    });
    cancel.addEventListener('click', () => this.closePrompt(true));
    form.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        this.closePrompt(true);
      }
    });
    this.dom.replaceChildren(form);
    this.dom.classList.add('self-toolbar-prompting');
    const first = inputs[0]?.[1];
    // After the tooltip is positioned.
    setTimeout(() => first?.focus(), 0);
  }

  private closePrompt(refocus: boolean): void {
    this.promptFor = null;
    this.dom.classList.remove('self-toolbar-prompting');
    if (this.view.state.field(toolbarState).prompt !== null) this.view.dispatch({ effects: formatPromptEffect.of(null) });
    this.formats = [];
    this.render();
    if (refocus) this.view.focus();
  }
}

/** Hides the toolbar while the pointer is down (selecting), and tracks editor focus. */
const pointerTracker = ViewPlugin.fromClass(
  class {
    private readonly onDown = (e: MouseEvent) => {
      if (e.button === 0) this.set(true);
    };
    private readonly onUp = () => this.set(false);
    /** Focus leaving the editor, except into its own toolbar, hides the toolbar. */
    private readonly onFocusOut = (e: FocusEvent) => {
      const to = e.relatedTarget;
      if (to instanceof Node && this.view.dom.contains(to)) return;
      setTimeout(() => {
        if (!this.live || this.view.dom.contains(this.view.dom.ownerDocument.activeElement)) return;
        const s = this.view.state.field(toolbarState, false);
        if (s?.focused) this.view.dispatch({ effects: focusEffect.of(false) });
      }, 0);
    };
    constructor(readonly view: EditorView) {
      view.contentDOM.addEventListener('mousedown', this.onDown);
      view.dom.ownerDocument.addEventListener('mouseup', this.onUp);
      view.dom.addEventListener('focusout', this.onFocusOut);
    }
    want = false;
    live = true;
    set(v: boolean): void {
      this.want = v;
      // Dispatch after the selection change the event causes; the last wish wins.
      setTimeout(() => {
        const s = this.live ? this.view.state.field(toolbarState, false) : undefined;
        if (s && s.dragging !== this.want) this.view.dispatch({ effects: dragEffect.of(this.want) });
      }, 0);
    }
    destroy(): void {
      this.live = false;
      this.view.contentDOM.removeEventListener('mousedown', this.onDown);
      this.view.dom.ownerDocument.removeEventListener('mouseup', this.onUp);
      this.view.dom.removeEventListener('focusout', this.onFocusOut);
    }
  },
);

const focusTracker = EditorView.focusChangeEffect.of((_state, focusing) => (focusing ? focusEffect.of(true) : null));

/** Alt-F10 moves the keyboard focus into the toolbar (arrows move, Escape returns). */
const toolbarKeys = keymap.of([
  {
    key: 'Alt-F10',
    run: (view) => {
      const first = view.dom.querySelector<HTMLButtonElement>('.self-toolbar .self-tb-btn');
      if (!first) return false;
      first.focus();
      return true;
    },
  },
]);

/** Opens the toolbar's value form for `f` (for commands and shortcuts of formats with params). */
export function promptFormat(view: EditorView, f: InlineFormat): void {
  view.dispatch({ effects: formatPromptEffect.of(f.id) });
}

/** The floating formatting toolbar. */
export function formatToolbar(): Extension {
  return [toolbarState, toolbarTooltip, pointerTracker, focusTracker, initialFocus, toolbarKeys];
}

/** Marks the toolbar state focused (views created with focus never get a focus change). */
const initialFocus = ViewPlugin.fromClass(
  class {
    constructor(view: EditorView) {
      if (view.hasFocus) setTimeout(() => view.dispatch({ effects: focusEffect.of(true) }), 0);
    }
  },
);
