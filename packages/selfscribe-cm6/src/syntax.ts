// Show syntax (D75): in hybrid mode every line stays source, styled like the rendered
// document. The engine's node decorations (D50) carry the rule that produced each node; the
// rule table (D52) says what that rule renders to (target, `where`, `group`, `verbatim`) and
// which `{css}` it has. From those this module builds, once per result:
//   - a mark over each styled node with the rule's text declarations (colour, weight, font,
//     decoration; box declarations too for inline rules), as an inline style;
//   - line decorations over block-level nodes: code cards for verbatim blocks, a quote bar,
//     monospaced table rows, muted hidden lines, heading spacing, and the rule's background
//     and borders as a box around the lines.
// Layout declarations (display, position, margins, sizes, vertical padding) never reach the
// source: a line must stay a line. Between results the set is mapped through the edits, so a
// keystroke costs a map, never a rebuild (06 §7).

import { Compartment, type EditorState, type Extension, type Range, StateField } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView } from '@codemirror/view';
import type { ClassStyle, Rule } from 'selfscribe';
import { getMode, modeFacet, showSyntaxFacet, syntaxShown } from './hybrid.js';
import { getCore, ruleById } from './state.js';

/** Holds the show-syntax extensions; `setShowSyntax` reconfigures it. */
export const syntaxCompartment = new Compartment();

/** CSS a source line or mark may take from a rule: never layout. */
const TEXT = new Set([
  'color',
  'font-weight',
  'font-style',
  'font-family',
  'font-variant',
  'font-variant-caps',
  'font-variant-numeric',
  'font-feature-settings',
  'font-stretch',
  'font-size',
  'text-decoration',
  'text-decoration-line',
  'text-decoration-color',
  'text-decoration-style',
  'text-decoration-thickness',
  'text-underline-offset',
  'text-transform',
  'text-shadow',
  'text-emphasis',
  'text-emphasis-color',
  'text-emphasis-style',
  'letter-spacing',
  'word-spacing',
  'opacity',
  'vertical-align',
]);

const BOX = /^(background(-color)?|border(-(left|right|top|bottom|inline-start|inline-end|radius|color|style|width))?|box-shadow|outline(-(color|style|width|offset))?)$/;

/** D42: nothing that could fetch or escape a declaration. */
const UNSAFE = /url\(|image\(|image-set\(|expression\(|javascript:|[@\\<>{}]/i;

/** `prop: value` split, prop lowercased; null when malformed or unsafe. */
export function splitDecl(decl: string): [string, string] | null {
  const i = decl.indexOf(':');
  if (i <= 0) return null;
  const prop = decl.slice(0, i).trim().toLowerCase();
  const value = decl.slice(i + 1).trim();
  if (!/^-?[a-z][a-z-]*$/.test(prop) || value === '' || UNSAFE.test(decl)) return null;
  return [prop, value];
}

/** Heading sizes of the source marks (theme.ts), so `font-size: 1.2em` on an h1 is not compounded. */
const HEADING_EM: Record<string, number> = { h1: 1.6, h2: 1.35, h3: 1.15 };

function scaleEm(value: string, factor: number): string {
  const m = /^([\d.]+)(em|%)$/.exec(value.trim());
  if (!m || factor === 1) return value;
  const n = Number(m[1]) / factor;
  return `${Number(n.toFixed(3))}${m[2]}`;
}

/** The horizontal part of a `padding` shorthand. */
function inlinePadding(value: string): string | null {
  const parts = value.trim().split(/\s+/);
  const x = parts.length === 1 ? parts[0] : parts[1];
  return x && !/[;]/.test(x) ? x : null;
}

/** What one kind of node looks like in show-syntax mode. */
export interface Look {
  /** Inline style for the node's range (text declarations, box for inline rules). */
  mark: string;
  /** Line classes for every line of a block-level node ('' for none). */
  line: string;
  /** Box declarations for the lines of a block-level node ('' for none). */
  box: [prop: string, value: string][];
}

/** The look of a node with class `cls` produced by `rule`, or null when it has none. */
export function lookOf(rule: Rule, cls: string, classStyles: readonly ClassStyle[] = []): Look | null {
  const target = cls.startsWith('self-t-') ? cls.slice('self-t-'.length) : '';
  // Split children (`td` of a `tr` rule) share the rule but not its element or style.
  const own = target === rule.target;
  const blockLevel = own && (rule.where === 'block' || rule.where === 'line');
  const group = rule.modifiers.group;
  let line = '';
  if (blockLevel) {
    if (target === 'hidden') line = 'self-sl-hidden';
    else if (rule.where === 'block' && (rule.modifiers.verbatim || target === 'pre' || target === 'code')) line = 'self-sl-code';
    else if (target === 'blockquote' || group === 'blockquote') line = 'self-sl-quote';
    else if (target === 'tr' || target === 'table' || group === 'table') line = 'self-sl-table';
    else if (target === 'hr') line = 'self-sl-hr';
    else if (/^h[1-6]$/.test(target)) line = `self-sl-heading self-sl-${target}`;
  }
  let mark = '';
  const box: [string, string][] = [];
  // A `class NAME { css }` the rule's target names comes first; the rule's own CSS wins (D130).
  const shared = own ? classStyles.filter((c) => rule.classes.includes(c.name)).flatMap((c) => c.style) : [];
  const decls = [...shared, ...(rule.style?.decls ?? [])];
  if (own && decls.length > 0) {
    let hasBox = false;
    for (const decl of decls) {
      const kv = splitDecl(decl);
      if (!kv) continue;
      const [prop, raw] = kv;
      if (TEXT.has(prop)) {
        const value = prop === 'font-size' ? scaleEm(raw, HEADING_EM[target] ?? 1) : raw;
        mark += `${prop}: ${value}; `;
      } else if (BOX.test(prop)) {
        if (blockLevel) box.push([prop, raw]);
        else {
          mark += `${prop}: ${raw}; `;
          hasBox = true;
        }
      } else if (!blockLevel && /^padding(-left|-right|-inline|-inline-start|-inline-end)?$/.test(prop)) {
        const x = prop === 'padding' ? inlinePadding(raw) : raw;
        if (x) mark += `${prop === 'padding' ? 'padding-inline' : prop}: ${x}; `;
        hasBox = true;
      }
    }
    if (hasBox) mark += 'box-decoration-break: clone; -webkit-box-decoration-break: clone; ';
    mark = mark.trim();
  }
  if (!mark && !line && box.length === 0) return null;
  return { mark, line, box };
}

/**
 * The inline style of one line of a box: background and side borders on every line, the top
 * border and radius on the first, the bottom ones on the last.
 */
export function boxStyle(box: readonly [string, string][], first: boolean, last: boolean): string {
  let css = '';
  let radius = '';
  for (const [prop, value] of box) {
    if (prop === 'border-radius') radius = value.split(/\s+/)[0] ?? '';
    else if (prop === 'border') {
      css += `border-left: ${value}; border-right: ${value}; `;
      if (first) css += `border-top: ${value}; `;
      if (last) css += `border-bottom: ${value}; `;
    } else if (prop === 'border-top') {
      if (first) css += `${prop}: ${value}; `;
    } else if (prop === 'border-bottom') {
      if (last) css += `${prop}: ${value}; `;
    } else if (prop.startsWith('outline') || prop === 'box-shadow' || /^border-(color|style|width)$/.test(prop)) {
      // A shadow or a bare border part per line would draw stripes, not a box.
      continue;
    } else css += `${prop}: ${value}; `;
  }
  if (radius) {
    if (first) css += `border-top-left-radius: ${radius}; border-top-right-radius: ${radius}; `;
    if (last) css += `border-bottom-left-radius: ${radius}; border-bottom-right-radius: ${radius}; `;
  }
  return css.trim();
}

/** Builds the show-syntax decorations of `state` from its last result. */
export function buildSyntax(state: EditorState): DecorationSet {
  if (!syntaxShown(state)) return Decoration.none;
  const core = getCore(state);
  const result = core.result;
  if (!result) return Decoration.none;
  const doc = state.doc;
  const len = doc.length;
  const looks = new Map<string, Look | null>();
  const marks = new Map<string, Decoration>();
  const lines = new Map<string, Decoration>();
  const out: Range<Decoration>[] = [];
  for (const d of result.decorations) {
    if (d.kind !== 'node' || d.rule === null) continue;
    const from = d.from;
    const to = Math.min(d.to, len);
    if (from < 0 || from >= to) continue;
    const key = `${d.rule} ${d.class}`;
    let look = looks.get(key);
    if (look === undefined) {
      const rule = ruleById(result.rules, d.rule);
      look = rule ? lookOf(rule, d.class, result.classStyles) : null;
      looks.set(key, look);
    }
    if (!look) continue;
    if (look.mark) {
      let deco = marks.get(look.mark);
      if (!deco) {
        deco = Decoration.mark({ class: 'self-sx', attributes: { style: look.mark } });
        marks.set(look.mark, deco);
      }
      out.push(deco.range(from, to));
    }
    if (look.line || look.box.length > 0) {
      const a = doc.lineAt(from).number;
      const b = doc.lineAt(Math.max(from, to - 1)).number;
      for (let n = a; n <= b; n++) {
        const first = n === a;
        const last = n === b;
        const cls = `self-sl ${look.line}${first ? ' self-sl-first' : ''}${last ? ' self-sl-last' : ''}`.replace(/\s+/g, ' ').trim();
        const style = look.box.length > 0 ? boxStyle(look.box, first, last) : '';
        const lk = `${cls}|${style}`;
        let deco = lines.get(lk);
        if (!deco) {
          deco = Decoration.line(style ? { class: cls, attributes: { style } } : { class: cls });
          lines.set(lk, deco);
        }
        out.push(deco.range(doc.line(n).from));
      }
    }
  }
  return Decoration.set(out, true);
}

/** The show-syntax decorations: rebuilt per result (and on reconfiguration), mapped per edit. */
export const syntaxField = StateField.define<DecorationSet>({
  create: buildSyntax,
  update(deco, tr) {
    if (tr.reconfigured || getCore(tr.state).generation !== getCore(tr.startState).generation) return buildSyntax(tr.state);
    return tr.docChanged ? deco.map(tr.changes) : deco;
  },
  provide: (f) => EditorView.decorations.from(f),
});

/** The class that switches the show-syntax styles on. */
const syntaxAttributes = EditorView.editorAttributes.compute([showSyntaxFacet, modeFacet], (s): Record<string, string> =>
  syntaxShown(s) ? { class: 'self-syntax' } : {},
);

/** The extensions for show syntax `on` (for `syntaxCompartment`). */
export function syntaxExtension(on: boolean): Extension {
  return on ? [showSyntaxFacet.of(true), syntaxField, syntaxAttributes] : [];
}

/** Whether `state` has show syntax switched on (it shows only in hybrid mode). */
export function getShowSyntax(state: EditorState): boolean {
  return state.facet(showSyntaxFacet);
}

/** A line and its distance from the top of the scroller, to keep in place across a relayout. */
export interface ScrollAnchor {
  pos: number;
  offset: number;
}

/** The caret line when it is visible, else the first visible line. */
export function scrollAnchor(view: EditorView): ScrollAnchor | null {
  try {
    const box = view.scrollDOM.getBoundingClientRect();
    if (box.height <= 0) return null;
    const head = view.state.selection.main.head;
    const caret = view.lineBlockAt(head);
    const top = caret.top + view.documentTop;
    if (top >= box.top && top < box.bottom) return { pos: head, offset: top - box.top };
    const first = view.lineBlockAtHeight(box.top - view.documentTop);
    return { pos: first.from, offset: first.top + view.documentTop - box.top };
  } catch {
    return null;
  }
}

/**
 * Scrolls so `anchor` is back at its distance from the top once the view has measured the new
 * layout, and keeps it there for a few frames while line heights settle (lines measured for
 * the first time, widgets that finish hydrating). A scroll by the user ends it.
 */
export function keepAnchor(view: EditorView, anchor: ScrollAnchor, frames = 24): void {
  let left = frames;
  let stopped = false;
  const stop = (): void => {
    stopped = true;
  };
  const events = ['wheel', 'pointerdown', 'keydown', 'touchstart'] as const;
  for (const e of events) view.scrollDOM.addEventListener(e, stop, { once: true, passive: true });
  const done = (): void => {
    for (const e of events) view.scrollDOM.removeEventListener(e, stop);
  };
  const step = (): void => {
    view.requestMeasure({
      read: (v) => {
        const pos = Math.min(anchor.pos, v.state.doc.length);
        return v.lineBlockAt(pos).top + v.documentTop - v.scrollDOM.getBoundingClientRect().top;
      },
      write: (now, v) => {
        if (stopped) return done();
        const delta = now - anchor.offset;
        if (Math.abs(delta) >= 1) v.scrollDOM.scrollTop += delta;
        if (--left > 0 && v.dom.isConnected) requestAnimationFrame(step);
        else done();
      },
    });
  };
  step();
}

/** Shows or hides syntax in hybrid mode (D75), keeping the caret line in place on screen. */
export function setShowSyntax(view: EditorView, on: boolean): void {
  if (syntaxCompartment.get(view.state) === undefined || getShowSyntax(view.state) === on) return;
  const anchor = getMode(view.state) === 'hybrid' ? scrollAnchor(view) : null;
  view.dispatch({ effects: syntaxCompartment.reconfigure(syntaxExtension(on)) });
  if (anchor) keepAnchor(view, anchor);
}
