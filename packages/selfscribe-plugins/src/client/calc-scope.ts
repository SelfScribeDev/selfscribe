/**
 * Working out a whole document's sums together (D285). Every block is worked out with the names
 * of the others in reach; since a block may use a name written further down, the round is
 * repeated until nothing changes. A name never reaches the block it is made in, and names that
 * need each other stay unknown, because each round starts from what the last one could work out.
 */

import { linkKey, type CalcDoc, type CalcTable } from "./calc-doc.js";
import { CalcError, CURRENCIES, evaluate, evaluateSheet, nameKey, roundDec, add, div, plain, type CalcScope, type CalcValue } from "./calc.js";
import { currencyOf, moneyColumns, parseCurrency } from "./view/numbers.js";
import { cmpDec, decText, parseDec } from "./view/model.js";

/** Every name a document gives a number, and what each block can use. */
export interface Solved {
  names: ReadonlyMap<string, CalcValue>;
  /** The names in reach of sum `i`: the other blocks', the nearest above first. */
  reach(i: number): ReadonlyMap<string, CalcValue>;
}

const same = (a: CalcValue | undefined, b: CalcValue): boolean => !!a && a.unit === b.unit && a.pct === b.pct && a.v.m === b.v.m && a.v.s === b.v.s;

function sameNames(a: ReadonlyMap<string, CalcValue>, b: ReadonlyMap<string, CalcValue>): boolean {
  if (a.size !== b.size) return false;
  for (const [k, v] of b) if (!same(a.get(k), v)) return false;
  return true;
}

/** `sum(bills.amount)` and its kind, from a document's table. */
export function tableValue(doc: CalcDoc, fn: string, table: string, column: string | null): CalcValue {
  const t: CalcTable | undefined = doc.tables.get(table.toLowerCase());
  if (!t) throw new CalcError(`No table “${table}” here`);
  if (fn === "count" && column === null) return plain({ m: BigInt(t.rows.length), s: 0 });
  const want = nameKey(column ?? "");
  const at = t.columns.findIndex((c) => nameKey(c.name) === want || nameKey(currencyOf(c.name)?.words ?? c.name) === want);
  const col = t.columns[at];
  if (!col) throw new CalcError(`“${table}” has no column “${column ?? ""}”`);
  const cells = t.rows.map((r) => (r[at] ?? "").trim()).filter(Boolean);
  if (fn === "count") return plain({ m: BigInt(cells.length), s: 0 });
  const cur = parseCurrency(doc.currency);
  // The sign of the column's own name, else the document's on a column of money.
  const own = currencyOf(col.name)?.sign ?? (cur && moneyColumns(t.columns as Parameters<typeof moneyColumns>[0], cur).has(at) ? cur.sign : null);
  const unit = own && CURRENCIES.includes(own) ? own : null;
  const values = cells.map((c) => parseDec(c)).filter((v) => v !== null).map((v): CalcValue => ({ v, unit, pct: false }));
  if (cells.length > 0 && values.length === 0) throw new CalcError(`“${col.name}” holds no numbers`);
  const total = values.reduce((a, b) => add(a, b), { v: { m: 0n, s: 0 }, unit, pct: false } as CalcValue);
  if (fn === "sum") return total;
  if (values.length === 0) throw new CalcError(`“${table}” has no rows`);
  if (fn === "avg") return div(total, plain({ m: BigInt(values.length), s: 0 }));
  return values.reduce((a, b) => ((fn === "min" ? cmpDec(b.v, a.v) < 0 : cmpDec(b.v, a.v) > 0) ? b : a));
}

/** A number of the document called `name`; null when that is the document asking. */
export type OtherValue = (name: string, what: string) => CalcValue | null;

export function scopeOf(doc: CalcDoc, names: ReadonlyMap<string, CalcValue>, other: OtherValue): CalcScope {
  return { names, table: (fn, table, column) => tableValue(doc, fn, table, column), other };
}

/** Works a document out. */
export function solve(doc: CalcDoc, other: OtherValue): Solved {
  const blocks = doc.sums.map((s, i) => ({ ...s, i })).filter((s) => !s.inline);
  let made: ReadonlyMap<string, CalcValue>[] = doc.sums.map(() => new Map());
  const reachIn = (from: readonly ReadonlyMap<string, CalcValue>[], i: number): Map<string, CalcValue> => {
    const out = new Map<string, CalcValue>();
    const take = (k: number): void => {
      for (const [name, v] of from[k] ?? []) if (!out.has(name)) out.set(name, v);
    };
    for (let k = i - 1; k >= 0; k--) take(k);
    for (let k = i + 1; k < from.length; k++) take(k);
    return out;
  };
  for (let round = 0; round <= blocks.length; round++) {
    const next = made.slice();
    let changed = false;
    for (const b of blocks) {
      const names = evaluateSheet(b.text, scopeOf(doc, reachIn(next, b.i), other)).names;
      if (sameNames(made[b.i] as ReadonlyMap<string, CalcValue>, names)) continue;
      next[b.i] = names;
      changed = true;
    }
    made = next;
    if (!changed) break;
  }
  return { names: reachIn(made, doc.sums.length), reach: (i) => reachIn(made, i) };
}

/**
 * A number of `doc` said from outside it: one of its names (`left each month`) or a total of a
 * table (`sum(bills.amount)`). `via` holds the documents being worked out, so two that use each
 * other stop with a reason.
 */
export function valueIn(doc: CalcDoc, name: string, what: string, other: OtherValue): CalcValue {
  const { names } = solve(doc, other);
  const v = names.get(nameKey(what));
  if (v) return v;
  if (/\(/.test(what)) return evaluate(what, new Map(), undefined, scopeOf(doc, names, other)).value;
  throw new CalcError(`“${name}” has no number called “${what}”`);
}

/** A value as text, and back: what a file that travels alone keeps (`CalcFrozen`). */
export const freeze = (v: CalcValue): { value: string; unit: string | null; pct: boolean } => ({ value: decText(roundDec(v.v, 12)), unit: v.unit, pct: v.pct });
export function thaw(f: { value: string; unit: string | null; pct: boolean }): CalcValue | null {
  const v = parseDec(f.value);
  return v ? { v, unit: f.unit, pct: f.pct } : null;
}

export { linkKey };
