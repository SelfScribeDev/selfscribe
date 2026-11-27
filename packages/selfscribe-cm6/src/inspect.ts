// Inspector data (06 §3): the rule-produced nodes at a position, from the `node`
// decorations (D50), and override chains from the D52 rule table (`overridden_by`).

import type { Rule } from 'selfscribe';
import type { WorkerResult } from 'selfscribe/worker';
import { ruleById } from './state.js';

/** What the inspector shows for a position (06 §3). */
export interface Inspection {
  /** The innermost rule-produced node at the position. */
  rule: Rule;
  /** Its span (UTF-16). */
  from: number;
  to: number;
  /** Rules this one replaced, oldest first, then `rule` itself (02 §6 override chain). */
  chain: Rule[];
  /** Every rule-produced node containing the position, innermost first. */
  stack: { rule: Rule; from: number; to: number }[];
}

interface NodeIndex {
  from: number[];
  to: number[];
  rule: number[];
  /** Largest `to` among entries 0..i, so a backward scan can stop early. */
  maxTo: number[];
}

const indexes = new WeakMap<WorkerResult, NodeIndex>();

function nodeIndex(result: WorkerResult): NodeIndex {
  let idx = indexes.get(result);
  if (idx) return idx;
  idx = { from: [], to: [], rule: [], maxTo: [] };
  let max = -1;
  for (const d of result.decorations) {
    if (d.kind !== 'node' || d.rule === null || d.to < d.from) continue;
    idx.from.push(d.from);
    idx.to.push(d.to);
    idx.rule.push(d.rule);
    max = Math.max(max, d.to);
    idx.maxTo.push(max);
  }
  indexes.set(result, idx);
  return idx;
}

/**
 * The rule and override chain at `pos` (UTF-16), or null outside any rule output. A node
 * contains `pos` when `from <= pos <= to`, so a caret right after a node still inspects it.
 */
export function inspectAt(result: WorkerResult, pos: number): Inspection | null {
  const idx = nodeIndex(result);
  // Last entry starting at or before pos (entries are sorted by start, D50).
  let lo = 0;
  let hi = idx.from.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((idx.from[mid] as number) <= pos) lo = mid + 1;
    else hi = mid;
  }
  const hits: { rule: Rule; from: number; to: number; order: number }[] = [];
  for (let i = lo - 1; i >= 0 && (idx.maxTo[i] as number) >= pos; i--) {
    const to = idx.to[i] as number;
    if (to < pos) continue;
    const rule = ruleById(result.rules, idx.rule[i] as number);
    if (rule) hits.push({ rule, from: idx.from[i] as number, to, order: i });
  }
  if (hits.length === 0) return null;
  // Innermost first: shortest span; for equal spans the later (nested) decoration.
  hits.sort((a, b) => a.to - a.from - (b.to - b.from) || b.order - a.order);
  const top = hits[0] as (typeof hits)[number];
  return {
    rule: top.rule,
    from: top.from,
    to: top.to,
    chain: overrideChain(result.rules, top.rule),
    stack: hits.map(({ rule, from, to }) => ({ rule, from, to })),
  };
}

/** Rules replaced by `rule`, oldest first, ending with `rule` (via `overridden_by`). */
export function overrideChain(rules: Rule[], rule: Rule): Rule[] {
  const chain: Rule[] = [];
  const seen = new Set<number>([rule.id]);
  let frontier = [rule.id];
  while (frontier.length > 0) {
    const next: number[] = [];
    for (const r of rules) {
      if (r.overridden_by !== null && frontier.includes(r.overridden_by) && !seen.has(r.id)) {
        seen.add(r.id);
        chain.push(r);
        next.push(r.id);
      }
    }
    frontier = next;
  }
  chain.sort((a, b) => a.id - b.id);
  chain.push(rule);
  return chain;
}
