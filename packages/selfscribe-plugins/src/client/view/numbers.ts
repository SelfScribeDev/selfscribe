/**
 * How a view writes the figures of a number column: in its cells, its totals, its tiles and a
 * chart's axis. Thousands are grouped (`12,500`). A column whose name carries a currency
 * (`price £`, `€ refunded`, `cost (CHF)`, `fare in $`) is money: its figures carry the sign,
 * with no pence when every value is whole and two places when any has pence. A total of any
 * other column shows as many places as the column's values are written with (`3,241.50`),
 * where a cell keeps its own. A column of years (`1998`, `2026`) is not grouped.
 *
 * A document can name its currency once, `set currency £`: then the number columns that are
 * clearly money (`amount`, `price`, `spent`, `revenue`…, or worked out from such) carry it,
 * and counts, rates, hours and years do not. `with rate` and `without deposit` after the sign
 * name columns the guess gets wrong. The engine keeps `set` values without reading them; the
 * host puts this one on the page as the custom property `--self-currency` (`currencyVars`),
 * and a view reads it there (`readCurrency`).
 *
 * Display only: the records, sorting, filters and editing keep the text as written. Pure
 * functions, apart from `readCurrency`.
 */

import { parseDec, type Column, type Dec } from "./model.js";
import { datesVars, pageValue } from "./dateshow.js";

/** The currency signs a column's name can carry. */
const SIGNS = "£€$¥₹₩₽₺₪₫₴₦฿₱₲₵₡₸₼₾";
const LEADING = new RegExp(`^([${SIGNS}])\\s*(.*)$`, "u");
const BRACKETED = new RegExp(`^(.*?)\\s*\\(\\s*([${SIGNS}]|[A-Z]{3})\\s*\\)$`, "u");
const TRAILING = new RegExp(`^(.*?\\S)\\s*(?:\\s+in\\s+)?([${SIGNS}])$`, "u");

export interface Currency {
  /** The sign (`£`) or the code (`CHF`) the figures carry. */
  sign: string;
  /** The name without it: the words a tile or a total uses (`refunded`). */
  words: string;
}

/** The currency a column's name carries (`€ refunded`, `amount £`, `price (£)`, `cost (CHF)`, `fare in $`), or null. */
export function currencyOf(name: string): Currency | null {
  const t = name.trim();
  const m = LEADING.exec(t) ?? BRACKETED.exec(t) ?? TRAILING.exec(t);
  if (!m) return null;
  const [sign, words] = LEADING.test(t) ? [m[1] as string, m[2] as string] : [m[2] as string, m[1] as string];
  return { sign, words: words.trim() || t };
}

// ------------------------------------------------------------------ the document's currency

/** The custom property a host sets on the page from `set currency` (its value as a CSS string). */
export const CURRENCY_VAR = "--self-currency";

/** `set currency £ with rate without deposit`: the sign or code, and the columns named either way (lower case). */
export interface DocCurrency {
  sign: string;
  with: string[];
  without: string[];
}

const DOC_SIGN = new RegExp(`^(?:[${SIGNS}]|[A-Za-z]{3})$`, "u");

/** A `set currency` value read, or null when it does not start with a sign or a three-letter code. */
export function parseCurrency(value: string | null | undefined): DocCurrency | null {
  const [sign = "", ...rest] = (value ?? "").trim().split(/\s+/);
  if (!DOC_SIGN.test(sign)) return null;
  const out: DocCurrency = { sign: /^[A-Za-z]{3}$/.test(sign) ? sign.toUpperCase() : sign, with: [], without: [] };
  // ` with a, b without c`: each word starts a list of column names, split at commas.
  const parts = ` ${rest.join(" ")}`.split(/\s+(with|without)\s+/i);
  for (let i = 1; i + 1 < parts.length; i += 2) {
    const names = (parts[i + 1] as string).split(",").map((n) => n.trim().replace(/^"(.*)"$/, "$1").toLowerCase()).filter(Boolean);
    out[(parts[i] as string).toLowerCase() === "with" ? "with" : "without"].push(...names);
  }
  return out;
}

/**
 * The page's custom property for a `set currency` value, for a host to put on the element the
 * document is drawn in: `{ "--self-currency": "\"£\"" }`, or nothing for a value that is not a
 * currency. The value is a CSS string, so no text of the document can end it.
 */
export function currencyVars(value: string | null | undefined): Record<string, string> {
  if (!parseCurrency(value)) return {};
  const text = (value ?? "").trim().replace(/[\u0000-\u001f\u007f]/g, " ").replace(/[\\"]/g, "\\$&");
  return { [CURRENCY_VAR]: `"${text}"` };
}

/** The document's currency where `el` is drawn (the `--self-currency` its page gives it), or null. */
export function readCurrency(el: Element): DocCurrency | null {
  return parseCurrency(pageValue(el, CURRENCY_VAR));
}

/** Every page variable data views read, from the document's `set currency` and `set dates`, for a host to put on the page. */
export function viewPageVars(setting: (key: string) => string | null): Record<string, string> {
  return { ...currencyVars(setting("currency")), ...datesVars(setting("dates")) };
}

/** Words that make a column money under `set currency`. */
const MONEY_WORDS = /\b(?:amounts?|prices?|costs?|budgets?|planned|billed|bills?|spent|spend|left|revenues?|margins?|fees?|paid|unpaid|pay|balances?|income|expenses?|salary|salaries|wages?|rent|tax|vat|profits?|sales|refunds?|refunded|deposits?|charges?|owed|owing|due|cleared|savings|saved|fares?|tips?|discounts?|subtotal|net|gross)\b/i;
/**
 * Words that make it not money: counts, rates, time, sizes, shares, years. `total` is neither:
 * a total of counts is as common as a total of money (a pivot's `total` column).
 */
const NOT_MONEY = /%|\b(?:counts?|number|no|qty|quantity|quantities|orders|items|units|pieces|people|guests|seats|hours|hrs|days|weeks|months|minutes|mins|km|miles|kg|points|score|rates?|percent|pct|share|ratio|years?|age|stock|records)\b/i;

/** A name that says money, read alone. */
function moneyName(name: string): boolean {
  return MONEY_WORDS.test(name) && !NOT_MONEY.test(name);
}

/**
 * The number columns of a table that carry the document's currency: named in `with`, or
 * named as money (`amount`, `spent`, `revenue`…), or worked out from money (`left = planned -
 * sum(bills.amount)`, `margin = qty * (price - cost)`). Never a column named in `without`, one
 * whose name says it is a count, a rate, a time or a share, or one with a sign of its own.
 */
export function moneyColumns(columns: readonly Pick<Column, "name" | "type" | "calc">[], cur: DocCurrency): Set<number> {
  const byName = new Map(columns.map((c, i) => [c.name.trim().toLowerCase(), i] as const));
  const memo = new Map<number, boolean>();
  const money = (i: number, seen: Set<number>): boolean => {
    const known = memo.get(i);
    if (known !== undefined) return known;
    const col = columns[i];
    if (!col || col.type !== "number" || currencyOf(col.name) || seen.has(i)) return false;
    seen.add(i);
    const name = col.name.trim().toLowerCase();
    let is: boolean;
    if (cur.without.includes(name)) is = false;
    else if (cur.with.includes(name)) is = true;
    else if (NOT_MONEY.test(name)) is = false;
    else if (MONEY_WORDS.test(name)) is = true;
    else is = col.calc !== undefined && fromMoney(col.calc, seen);
    memo.set(i, is);
    return is;
  };
  // A worked-out column is money when its sum names a money column of this table, or another
  // table's (`bills.amount`) by a money name. Text in single quotes is not a name.
  const fromMoney = (calc: string, seen: Set<number>): boolean => {
    const names = calc.replace(/'(?:[^']|'')*'/g, " ").matchAll(/"([^"]+)"|([A-Za-z_]\w*)(?:\.(?:"([^"]+)"|([A-Za-z_]\w*)))?/g);
    for (const m of names) {
      const other = m[3] ?? m[4];
      if (other !== undefined) {
        if (cur.with.includes(other.toLowerCase()) || moneyName(other)) return true;
        continue;
      }
      const i = byName.get((m[1] ?? m[2] ?? "").toLowerCase());
      if (i !== undefined && money(i, seen)) return true;
    }
    return false;
  };
  const out = new Set<number>();
  columns.forEach((_, i) => {
    if (money(i, new Set())) out.add(i);
  });
  return out;
}

/** How a column's figures are written, from all of its values. */
export interface NumberLook {
  /** The currency sign or code, or `""`. */
  sign: string;
  /** The most places after the point any value is written with (`1095.00` has 2). */
  places: number;
  /** Some value has pence: a fraction that is not zero. */
  pence: boolean;
  /** Thousands are grouped; not in a column of years. */
  group: boolean;
}

const PLAIN: NumberLook = { sign: "", places: 0, pence: false, group: true };

const fraction = (d: Dec): boolean => d.s > 0 && d.m % 10n ** BigInt(d.s) !== 0n;

/** A name that says its column holds years. */
const YEAR_NAME = /\b(?:years?|yr|born|founded|built|since|vintage|season)\b/i;

/**
 * The look of column `col` from its values (every record's, not only those shown). Grouping
 * `2026` as `2,026` would misread a year, so a column is not grouped when its name says years,
 * or when it has two values or more and each is a whole year from 1800 to 2100. One `1197` among
 * empty cells is a number, not a year. `money` is the document's currency where the column is
 * money by it (`moneyColumns`); a sign in the column's own name wins.
 */
export function numberLook(col: Pick<Column, "name" | "type">, values: Iterable<string>, money = ""): NumberLook {
  if (col.type !== "number") return PLAIN;
  let places = 0;
  let pence = false;
  let count = 0;
  let years = true;
  for (const raw of values) {
    const v = raw.trim();
    const d = v === "" ? null : parseDec(v);
    if (!d) continue;
    count++;
    places = Math.max(places, d.s);
    pence ||= fraction(d);
    if (!/^\d{4}$/.test(v) || Number(v) < 1800 || Number(v) > 2100) years = false;
  }
  const group = !(YEAR_NAME.test(col.name) || (count >= 2 && years));
  return { sign: currencyOf(col.name)?.sign ?? money, places: Math.min(places, 15), pence, group };
}

/** `d` to `places` places, half away from zero. */
function rounded(d: Dec, places: number): Dec {
  if (d.s <= places) return { m: d.m * 10n ** BigInt(places - d.s), s: places };
  const div = 10n ** BigInt(d.s - places);
  const neg = d.m < 0n;
  const abs = neg ? -d.m : d.m;
  let q = abs / div;
  if ((abs % div) * 2n >= div) q += 1n;
  return { m: neg ? -q : q, s: places };
}

/** Digits in threes: `1234567` as `1,234,567`. */
function grouped(int: string): string {
  return int.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/**
 * A figure of a column with look `look`: `12500` as `12,500`, `£12,500` or `£12,500.00`. A
 * total (`total`: the kind of total it is) shows at least as many places as the column's
 * values; a cell keeps its own. A sum or an average is grouped even in a column of years.
 * Text that is not a number is given back as it is.
 */
export function sayNumber(text: string, look: NumberLook, total: "sum" | "avg" | "min" | "max" | null = null): string {
  const d = parseDec(text);
  if (!d) return text;
  const money = look.sign !== "";
  // Money: whole units when every value is whole, else pence (or the places the values use).
  const places = money ? (look.pence || fraction(d) ? Math.max(2, look.places) : 0) : total ? Math.max(look.places, d.s) : d.s;
  const r = rounded(d, places);
  const neg = r.m < 0n;
  let digits = (neg ? -r.m : r.m).toString().padStart(places + 1, "0");
  const int = digits.slice(0, digits.length - places);
  const frac = digits.slice(digits.length - places);
  digits = `${look.group || total === "sum" || total === "avg" ? grouped(int) : int}${places > 0 ? `.${frac}` : ""}`;
  const sign = !money ? "" : /^[A-Z]{3}$/.test(look.sign) ? `${look.sign} ` : look.sign;
  return `${neg ? "-" : ""}${sign}${digits}`;
}

/** A count of things, grouped: `1,250`. */
export function sayCount(n: number): string {
  return grouped(String(n));
}

/** Text as a heading starts: its first letter a capital (`still to pay` is `Still to pay`). */
export function heading(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * A total's name as a chart's legend, an axis and a totals line write it: a sum by its column
 * (`Planned`), the others with what they are (`Average joints`, `Lowest price`, `Highest
 * score`), a count as `Records`. `words` is the column's name without its currency
 * (`currencyOf`). The engine's static output names them the same way (data/figures.rs).
 */
export function totalHeading(agg: "count" | "sum" | "avg" | "min" | "max", words: string | null): string {
  const w = words ?? "";
  if (agg === "count") return "Records";
  if (agg === "sum") return heading(w);
  return heading(`${agg === "avg" ? "average" : agg === "min" ? "lowest" : "highest"} ${w}`);
}

/** A column's name in a total's words: without the currency a number column's name carries. */
export function totalWords(col: Pick<Column, "name" | "type"> | undefined, name: string): string {
  return (col?.type === "number" ? currencyOf(name)?.words : undefined) ?? name;
}
