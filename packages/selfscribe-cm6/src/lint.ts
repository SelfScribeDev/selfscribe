// Engine diagnostics as `@codemirror/lint` diagnostics (06 §1).

import type { Action as LintAction, Diagnostic as LintDiagnostic } from '@codemirror/lint';
import type { ChangeSpec, EditorState, Text } from '@codemirror/state';
import type { WorkerResult } from 'selfscribe/worker';
import { plainMessage } from './plain.js';

/** One diagnostic of an engine result (`selfscribe`'s `Diagnostic`). */
export type EngineDiagnostic = WorkerResult['diagnostics'][number];

// ------------------------------------------------------------------ text fixes

/**
 * The text edit of a quick fix, worked out against `state` for a problem now at `from`..`to`
 * (positions in `state`). Null when the fix no longer applies (the text moved on).
 */
export type FixEdit = (state: EditorState, from: number, to: number) => ChangeSpec | null | undefined;

/** A quick fix that only edits the text: "Fix problems…" can preview it and apply many at once. */
export interface TextFixAction extends LintAction {
  readonly edit: FixEdit;
}

/**
 * A quick fix that edits the text. Its button and "Fix problems…" run the same `edit`: the
 * button dispatches it at once, the dialog gathers several into one undo step.
 */
export function textFix(name: string, edit: FixEdit, userEvent = 'input.quickfix'): TextFixAction {
  return {
    name,
    edit,
    apply: (view, from, to) => {
      const changes = edit(view.state, from, to);
      if (changes) view.dispatch({ changes, userEvent });
    },
  };
}

/** True for a fix made with {@link textFix}. */
export function isTextFix(action: LintAction): action is TextFixAction {
  return typeof (action as Partial<TextFixAction>).edit === 'function';
}

/** The class of the "Fix all like this…" link a host adds to a problem's fixes. */
export const FIX_ALL_CLASS = 'cm-fixAllLink';

/** True for the "Fix all like this…" link (it opens a dialog; it is not a fix). */
export function isFixAllLink(action: LintAction): boolean {
  return action.markClass === FIX_ALL_CLASS;
}

/**
 * A host's "Fix all like this…" link for a problem that has a text fix: given the problem, the
 * engine's own diagnostic behind it (null for the host's checks) and every problem of the
 * text, it returns the link, or null for none.
 */
export type FixAllLink = (d: LintDiagnostic, engine: EngineDiagnostic | null, all: readonly LintDiagnostic[]) => LintAction | null;

let fixAllLink: FixAllLink | null = null;

/** Sets (or, with null, removes) the host's "Fix all like this…" link. */
export function setFixAllLink(link: FixAllLink | null): void {
  fixAllLink = link;
}

const engineOf = new WeakMap<LintDiagnostic, EngineDiagnostic>();

/** The engine's diagnostic a problem was made from (its message as the engine wrote it), if any. */
export function engineDiagnosticOf(d: LintDiagnostic): EngineDiagnostic | null {
  return engineOf.get(d) ?? null;
}

/**
 * Quick fixes for engine diagnostics (v1.2): the host registers a provider that returns lint
 * actions for the diagnostics it can fix (for example "Enable plugin chart" for `unknown
 * target 'chart'`); the actions show in the lint tooltip and the lint panel. `d` is the
 * engine's diagnostic, with its message as the engine wrote it (no file prefix).
 */
export type DiagnosticActionProvider = (d: EngineDiagnostic, result: WorkerResult) => readonly LintAction[] | null | undefined;

const providers = new Set<DiagnosticActionProvider>();

/** Registers a quick-fix provider; returns a function that removes it. */
export function registerDiagnosticActions(provider: DiagnosticActionProvider): () => void {
  providers.add(provider);
  return () => {
    providers.delete(provider);
  };
}

/**
 * Extra diagnostics a host computes from a result and the text (v1.4 P: contrast checks on
 * rule colours). They join the engine's diagnostics on every result.
 */
export type DiagnosticSource = (result: WorkerResult, doc: Text) => readonly LintDiagnostic[];

const sources = new Set<DiagnosticSource>();

/** Registers a diagnostic source; returns a function that removes it. */
export function registerDiagnosticSource(source: DiagnosticSource): () => void {
  sources.add(source);
  return () => {
    sources.delete(source);
  };
}

function actionsFor(d: EngineDiagnostic, result: WorkerResult): LintAction[] {
  const out: LintAction[] = [];
  for (const provider of providers) {
    try {
      out.push(...(provider(d, result) ?? []));
    } catch {
      // A host's quick fix must never break the diagnostics themselves.
    }
  }
  return out;
}

/**
 * Converts the result's diagnostics for a document of length `len`. Diagnostics raised in
 * another file (an import or include, D66.5) cannot point into this text: they sit at the
 * start of the document with the file, line and column in the message. Registered providers
 * add their quick fixes as `actions`.
 */
export function lintDiagnostics(result: WorkerResult, len: number, doc?: Text): LintDiagnostic[] {
  const out: LintDiagnostic[] = [];
  for (const d of result.diagnostics) {
    const clamp = (n: number) => Math.max(0, Math.min(len, Number.isFinite(n) ? n : 0));
    let diagnostic: LintDiagnostic;
    if (d.file === null) {
      const from = clamp(d.from);
      diagnostic = { from, to: Math.max(from, clamp(d.to)), severity: d.severity, message: plainMessage(d.message), source: 'selfscribe' };
    } else {
      diagnostic = {
        from: 0,
        to: 0,
        severity: d.severity,
        message: `${d.file}, line ${d.line}: ${plainMessage(d.message)}`,
        source: 'selfscribe',
      };
    }
    if (providers.size > 0) {
      const actions = actionsFor(d, result);
      if (actions.length > 0) diagnostic.actions = actions;
    }
    engineOf.set(diagnostic, d);
    out.push(diagnostic);
  }
  if (doc) for (const d of hostDiagnostics(result, doc)) if (d.to <= len) out.push(d);
  return withFixAllLinks(out);
}

/** The problems with the host's "Fix all like this…" link after their fixes (copies, where added). */
function withFixAllLinks(list: LintDiagnostic[]): LintDiagnostic[] {
  const link = fixAllLink;
  if (!link) return list;
  return list.map((d) => {
    if (!d.actions?.some(isTextFix) || d.actions.some(isFixAllLink)) return d;
    let extra: LintAction | null = null;
    try {
      extra = link(d, engineOf.get(d) ?? null, list);
    } catch {
      // The link is a convenience: a failing host never costs the problem its fixes.
    }
    if (!extra) return d;
    const copy: LintDiagnostic = { ...d, actions: [...d.actions, { ...extra, markClass: FIX_ALL_CLASS }] };
    const engine = engineOf.get(d);
    if (engine) engineOf.set(copy, engine);
    return copy;
  });
}

/**
 * The diagnostics the host's own checks add to a result (contrast and the like). The status
 * bar counts them with the engine's, so its count matches the marks in the text.
 */
export function hostDiagnostics(result: WorkerResult, doc: Text): LintDiagnostic[] {
  // Asked twice per result (the marks in the text, the count in the status bar), and a check
  // may depend on more than the two (the theme): a check that reads the whole text keeps its
  // own last answer per text.
  const out: LintDiagnostic[] = [];
  for (const source of sources) {
    try {
      for (const d of source(result, doc)) if (d.from >= 0 && d.to <= doc.length && d.from <= d.to) out.push(d);
    } catch {
      // A host's checks must never break the engine's diagnostics.
    }
  }
  return out;
}
