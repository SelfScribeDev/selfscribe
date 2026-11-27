//! How a view writes figures and dates on the page (D82, amended 27 Nov 2026). The rules are the
//! client's (`numbers.ts` and `dateshow.ts` in the plugin package), so a page without the client
//! half (the CLI, a printed page, an e-mail) reads as the client draws it: thousands grouped, a
//! currency on money, a total to the places its column uses, a date in the reader's short form.
//! The shared vectors (`figures` in `spec/conformance/data/vectors.json`) hold both to the same
//! answers.
//!
//! Display only: the records, sorting, filters and the payload keep the text as written.

use super::spec::Agg;
use super::table::Table;
use super::types::{ColType, DateVal, Dec};
use std::fmt::Write as _;

/// The currency signs a column's name (or `set currency`) can carry.
pub const SIGNS: &str = "£€$¥₹₩₽₺₪₫₴₦฿₱₲₵₡₸₼₾";

fn is_sign(c: char) -> bool {
    SIGNS.contains(c)
}

/// The currency a column's name carries, and the name without it (the words a total uses).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Currency {
    pub sign: String,
    pub words: String,
}

/// The currency of a column named `name`: a sign before or after it (`€ refunded`, `amount £`,
/// `fare in $`) or a sign or a three-letter code in brackets at its end (`price (£)`,
/// `cost (CHF)`).
pub fn currency_of(name: &str) -> Option<Currency> {
    let t = name.trim();
    let make = |sign: String, words: &str| {
        let words = words.trim();
        Currency { sign, words: if words.is_empty() { t.to_string() } else { words.to_string() } }
    };
    // `€ refunded`: a sign first.
    let mut chars = t.chars();
    if let Some(first) = chars.next().filter(|c| is_sign(*c)) {
        return Some(make(first.to_string(), chars.as_str()));
    }
    // `cost (CHF)`, `price ( £ )`: a sign or a code in brackets at the end.
    if let Some(inner) = t.strip_suffix(')') {
        let inner = inner.trim_end();
        let mut code = None;
        if let Some(c) = inner.chars().last().filter(|c| is_sign(*c)) {
            code = Some((c.to_string(), inner.len() - c.len_utf8()));
        } else if inner.len() >= 3 {
            let tail = inner.get(inner.len() - 3..).filter(|s| s.bytes().all(|b| b.is_ascii_uppercase()));
            if let Some(tail) = tail {
                code = Some((tail.to_string(), inner.len() - 3));
            }
        }
        if let Some((sign, at)) = code {
            if let Some(before) = inner.get(..at).map(str::trim_end).and_then(|s| s.strip_suffix('(')) {
                return Some(make(sign, before));
            }
        }
    }
    // `amount £`, `fare in $`: a sign last, after a word.
    let last = t.chars().last().filter(|c| is_sign(*c))?;
    let rest = t.get(..t.len() - last.len_utf8())?;
    let trimmed = rest.trim_end();
    // ` in ` before the sign belongs to neither the name nor the sign, when spaces stand round it.
    let without_in = (rest.len() > trimmed.len())
        .then(|| trimmed.strip_suffix("in"))
        .flatten()
        .filter(|s| s.ends_with(char::is_whitespace))
        .map(str::trim_end)
        .filter(|s| !s.is_empty());
    let words = without_in.unwrap_or(trimmed);
    if words.is_empty() {
        return None;
    }
    Some(make(last.to_string(), words))
}

// ------------------------------------------------------------------ the document's currency

/// `set currency £ with rate without deposit`: the sign or code, and the columns named either
/// way (lower case).
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct DocCurrency {
    pub sign: String,
    pub with: Vec<String>,
    pub without: Vec<String>,
}

/// A `set currency` value read, or `None` when it does not start with a sign or a code.
pub fn parse_currency(value: &str) -> Option<DocCurrency> {
    let mut words = value.split_whitespace();
    let first = words.next()?;
    let mut chars = first.chars();
    let one_sign = chars.next().is_some_and(is_sign) && chars.next().is_none();
    let code = first.len() == 3 && first.bytes().all(|b| b.is_ascii_alphabetic());
    if !one_sign && !code {
        return None;
    }
    let mut out = DocCurrency {
        sign: if code { first.to_ascii_uppercase() } else { first.to_string() },
        with: Vec::new(),
        without: Vec::new(),
    };
    // ` with a, b without c`: each word starts a list of column names, split at commas. A word
    // right after another takes no list of its own (the space between them went to the first).
    let rest: Vec<&str> = words.collect();
    let mut lists: Vec<(bool, Vec<&str>)> = Vec::new();
    let mut last_word: Option<usize> = None;
    for (k, w) in rest.iter().enumerate() {
        let lower = w.to_ascii_lowercase();
        let starts = (lower == "with" || lower == "without")
            && k + 1 < rest.len()
            && (k == 0 || last_word != Some(k - 1));
        if starts {
            lists.push((lower == "with", Vec::new()));
            last_word = Some(k);
        } else if let Some((_, list)) = lists.last_mut() {
            list.push(w);
        }
    }
    for (with, list) in lists {
        let names = list.join(" ");
        for n in names.split(',') {
            let n = n.trim();
            let n = n.strip_prefix('"').and_then(|x| x.strip_suffix('"')).unwrap_or(n).to_lowercase();
            if !n.is_empty() {
                if with {
                    out.with.push(n);
                } else {
                    out.without.push(n);
                }
            }
        }
    }
    Some(out)
}

/// Words that make a column money under `set currency`.
const MONEY_WORDS: &[&str] = &[
    "amount",
    "amounts",
    "price",
    "prices",
    "cost",
    "costs",
    "budget",
    "budgets",
    "planned",
    "billed",
    "bill",
    "bills",
    "spent",
    "spend",
    "left",
    "revenue",
    "revenues",
    "margin",
    "margins",
    "fee",
    "fees",
    "paid",
    "unpaid",
    "pay",
    "balance",
    "balances",
    "income",
    "expense",
    "expenses",
    "salary",
    "salaries",
    "wage",
    "wages",
    "rent",
    "tax",
    "vat",
    "profit",
    "profits",
    "sales",
    "refund",
    "refunds",
    "refunded",
    "deposit",
    "deposits",
    "charge",
    "charges",
    "owed",
    "owing",
    "due",
    "cleared",
    "savings",
    "saved",
    "fare",
    "fares",
    "tip",
    "tips",
    "discount",
    "discounts",
    "subtotal",
    "net",
    "gross",
];

/// Words that make it not money: counts, rates, time, sizes, shares, years. `total` is neither.
const NOT_MONEY: &[&str] = &[
    "count",
    "counts",
    "number",
    "no",
    "qty",
    "quantity",
    "quantities",
    "orders",
    "items",
    "units",
    "pieces",
    "people",
    "guests",
    "seats",
    "hours",
    "hrs",
    "days",
    "weeks",
    "months",
    "minutes",
    "mins",
    "km",
    "miles",
    "kg",
    "points",
    "score",
    "rate",
    "rates",
    "percent",
    "pct",
    "share",
    "ratio",
    "year",
    "years",
    "age",
    "stock",
    "records",
];

/// Words that say a column holds years.
const YEAR_WORDS: &[&str] =
    &["year", "years", "yr", "born", "founded", "built", "since", "vintage", "season"];

/// The words of `s` as a regular expression's `\b` sees them: runs of ASCII letters, digits and
/// `_`, lower case.
fn words(s: &str) -> impl Iterator<Item = String> + '_ {
    s.split(|c: char| !(c.is_ascii_alphanumeric() || c == '_'))
        .filter(|w| !w.is_empty())
        .map(str::to_ascii_lowercase)
}

fn says(s: &str, list: &[&str]) -> bool {
    words(s).any(|w| list.contains(&w.as_str()))
}

fn not_money(name: &str) -> bool {
    name.contains('%') || says(name, NOT_MONEY)
}

/// A name that says money, read alone.
fn money_name(name: &str) -> bool {
    says(name, MONEY_WORDS) && !not_money(name)
}

/// One column as the money guess reads it.
pub struct MoneyCol<'a> {
    pub name: &'a str,
    pub number: bool,
    pub calc: Option<&'a str>,
}

/// The number columns that carry the document's currency: named in `with`, or named as money,
/// or worked out from money (`left = planned - sum(bills.amount)`). Never one named in
/// `without`, one whose name says a count, a rate, a time or a share, or one with a sign of its
/// own.
pub fn money_columns(columns: &[MoneyCol<'_>], cur: &DocCurrency) -> Vec<bool> {
    let mut by_name: Vec<(String, usize)> = Vec::new();
    for (i, c) in columns.iter().enumerate() {
        let key = c.name.trim().to_lowercase();
        match by_name.iter_mut().find(|(k, _)| *k == key) {
            // A later column of the same name wins, as a map built in order has it.
            Some(slot) => slot.1 = i,
            None => by_name.push((key, i)),
        }
    }
    let mut guess = Guess { columns, cur, by_name, memo: vec![None; columns.len()] };
    (0..columns.len()).map(|i| guess.money(i, &mut Vec::new())).collect()
}

struct Guess<'a, 'c> {
    columns: &'a [MoneyCol<'c>],
    cur: &'a DocCurrency,
    by_name: Vec<(String, usize)>,
    memo: Vec<Option<bool>>,
}

impl Guess<'_, '_> {
    fn money(&mut self, i: usize, seen: &mut Vec<usize>) -> bool {
        if let Some(Some(known)) = self.memo.get(i) {
            return *known;
        }
        let Some(col) = self.columns.get(i) else { return false };
        if !col.number || currency_of(col.name).is_some() || seen.contains(&i) {
            return false;
        }
        seen.push(i);
        let name = col.name.trim().to_lowercase();
        let is = if self.cur.without.contains(&name) {
            false
        } else if self.cur.with.contains(&name) {
            true
        } else if not_money(&name) {
            false
        } else if says(&name, MONEY_WORDS) {
            true
        } else {
            col.calc.is_some_and(|calc| self.names_money(calc, seen))
        };
        if let Some(slot) = self.memo.get_mut(i) {
            *slot = Some(is);
        }
        is
    }

    /// A worked-out column is money when its sum names a money column of this table, or another
    /// table's by a money name (`bills.amount`). Text in single quotes is not a name.
    fn names_money(&mut self, calc: &str, seen: &mut Vec<usize>) -> bool {
        for (name, other) in names_in(&unquoted(calc)) {
            if let Some(other) = other {
                if self.cur.with.contains(&other.to_lowercase()) || money_name(&other) {
                    return true;
                }
                continue;
            }
            let key = name.to_lowercase();
            let found = self.by_name.iter().find(|(k, _)| *k == key).map(|(_, i)| *i);
            if let Some(i) = found {
                if self.money(i, seen) {
                    return true;
                }
            }
        }
        false
    }
}

/// `calc` with each text in single quotes (`'it''s'`) made a space.
fn unquoted(calc: &str) -> String {
    let chars: Vec<char> = calc.chars().collect();
    let mut out = String::with_capacity(calc.len());
    let mut i = 0;
    while let Some(&c) = chars.get(i) {
        if c != '\'' {
            out.push(c);
            i += 1;
            continue;
        }
        match quote_end(&chars, i) {
            Some(end) => {
                out.push(' ');
                i = end + 1;
            }
            None => {
                out.push(c);
                i += 1;
            }
        }
    }
    out
}

/// Where the quoted text opened at `open` ends, as `'(?:[^']|'')*'` finds it: at the first odd
/// run of quotes; else, giving back the last pair, at the first quote of it.
fn quote_end(chars: &[char], open: usize) -> Option<usize> {
    let mut i = open + 1;
    let mut last_pair: Option<usize> = None;
    while i < chars.len() {
        if chars.get(i) != Some(&'\'') {
            i += 1;
            continue;
        }
        let start = i;
        while chars.get(i) == Some(&'\'') {
            i += 1;
        }
        let run = i - start;
        if run % 2 == 1 {
            return Some(i - 1);
        }
        last_pair = Some(i - 2);
    }
    last_pair
}

fn is_word(c: char) -> bool {
    c.is_ascii_alphanumeric() || c == '_'
}

/// The names in a sum: `"a name"`, `name`, and `table.column` (`table."a column"`), as
/// `(name, Some(column))` for another table's.
fn names_in(text: &str) -> Vec<(String, Option<String>)> {
    let chars: Vec<char> = text.chars().collect();
    let quoted = |at: usize| -> Option<(String, usize)> {
        if chars.get(at) != Some(&'"') {
            return None;
        }
        let close = (at + 1..chars.len()).find(|&k| chars.get(k) == Some(&'"'))?;
        (close > at + 1).then(|| (chars.get(at + 1..close).unwrap_or(&[]).iter().collect(), close + 1))
    };
    let bare = |at: usize| -> Option<(String, usize)> {
        let first = *chars.get(at)?;
        if !(first.is_ascii_alphabetic() || first == '_') {
            return None;
        }
        let end =
            (at..chars.len()).find(|&k| !chars.get(k).copied().is_some_and(is_word)).unwrap_or(chars.len());
        Some((chars.get(at..end).unwrap_or(&[]).iter().collect(), end))
    };
    let mut out = Vec::new();
    let mut i = 0;
    while i < chars.len() {
        if let Some((name, next)) = quoted(i) {
            out.push((name, None));
            i = next;
        } else if let Some((name, next)) = bare(i) {
            let other = if chars.get(next) == Some(&'.') {
                quoted(next + 1).or_else(|| bare(next + 1))
            } else {
                None
            };
            match other {
                Some((col, after)) => {
                    out.push((name, Some(col)));
                    i = after;
                }
                None => {
                    out.push((name, None));
                    i = next;
                }
            }
        } else {
            i += 1;
        }
    }
    out
}

// ------------------------------------------------------------------ writing a figure

/// How a column's figures are written, from all of its values.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct NumberLook {
    /// The currency sign or code, or empty.
    pub sign: String,
    /// The most places after the point any value is written with (`1095.00` has 2).
    pub places: u32,
    /// Some value has pence: a fraction that is not zero.
    pub pence: bool,
    /// Thousands are grouped; not in a column of years.
    pub group: bool,
}

impl Default for NumberLook {
    fn default() -> Self {
        NumberLook { sign: String::new(), places: 0, pence: false, group: true }
    }
}

fn pow10(n: u32) -> i128 {
    10i128.checked_pow(n).unwrap_or(i128::MAX)
}

/// A fraction that is not zero.
fn fraction(d: Dec) -> bool {
    d.s > 0 && d.m % pow10(d.s) != 0
}

/// The look of a number column named `name` from its values (every record's). A column is not
/// grouped when its name says years, or when it has two values or more and each is a whole year
/// from 1800 to 2100. `money` is the document's currency where the column is money by it; a
/// sign in the column's own name wins.
pub fn number_look<'v>(name: &str, values: impl IntoIterator<Item = &'v str>, money: &str) -> NumberLook {
    let mut places = 0;
    let mut pence = false;
    let mut count = 0;
    let mut years = true;
    for raw in values {
        let v = raw.trim();
        let Some(d) = Dec::parse(v) else { continue };
        count += 1;
        places = places.max(d.s);
        pence |= fraction(d);
        let year = v.len() == 4
            && v.bytes().all(|b| b.is_ascii_digit())
            && v.parse::<u32>().is_ok_and(|y| (1800..=2100).contains(&y));
        if !year {
            years = false;
        }
    }
    let group = !(says(name, YEAR_WORDS) || (count >= 2 && years));
    NumberLook {
        sign: currency_of(name).map_or_else(|| money.to_string(), |c| c.sign),
        places: places.min(15),
        pence,
        group,
    }
}

/// `d` to `places` places, half away from zero.
fn rounded(d: Dec, places: u32) -> Dec {
    if d.s <= places {
        return Dec { m: d.m.saturating_mul(pow10(places - d.s)), s: places };
    }
    let div = pow10(d.s - places);
    let neg = d.m < 0;
    let abs = d.m.saturating_abs();
    let mut q = abs / div;
    if (abs % div).saturating_mul(2) >= div {
        q += 1;
    }
    Dec { m: if neg { -q } else { q }, s: places }
}

/// Digits in threes: `1234567` as `1,234,567`.
pub fn grouped(int: &str) -> String {
    let n = int.len();
    let mut out = String::with_capacity(n + n / 3);
    for (i, c) in int.chars().enumerate() {
        if i > 0 && (n - i) % 3 == 0 {
            out.push(',');
        }
        out.push(c);
    }
    out
}

/// A figure of a column with look `look`: `12500` as `12,500`, `£12,500` or `£12,500.00`. A
/// total (`total`: the kind of total it is) shows at least as many places as the column's values;
/// a cell keeps its own. A sum or an average is grouped even in a column of years. Text that is
/// not a number is given back as it is.
pub fn say_number(text: &str, look: &NumberLook, total: Option<Agg>) -> String {
    let Some(d) = Dec::parse(text) else { return text.to_string() };
    let money = !look.sign.is_empty();
    // Money: whole units when every value is whole, else pence (or the places the values use).
    let places = if money {
        if look.pence || fraction(d) {
            look.places.max(2)
        } else {
            0
        }
    } else if total.is_some() {
        look.places.max(d.s)
    } else {
        d.s
    };
    let r = rounded(d, places);
    let neg = r.m < 0;
    let digits = r.m.unsigned_abs().to_string();
    let p = places as usize;
    let digits =
        if digits.len() < p + 1 { format!("{}{digits}", "0".repeat(p + 1 - digits.len())) } else { digits };
    let split = digits.len() - p;
    let int = digits.get(..split).unwrap_or("0");
    let frac = digits.get(split..).unwrap_or("");
    let group = look.group || matches!(total, Some(Agg::Sum | Agg::Avg));
    let int = if group { grouped(int) } else { int.to_string() };
    let sign = if !money {
        String::new()
    } else if look.sign.len() == 3 && look.sign.bytes().all(|b| b.is_ascii_uppercase()) {
        format!("{} ", look.sign)
    } else {
        look.sign.clone()
    };
    format!("{}{sign}{int}{}{frac}", if neg { "-" } else { "" }, if p > 0 { "." } else { "" })
}

/// A count of things, grouped: `1,250`.
pub fn say_count(n: usize) -> String {
    grouped(&n.to_string())
}

/// Text as a heading starts: its first letter a capital (`still to pay` is `Still to pay`).
pub fn heading(text: &str) -> String {
    let mut chars = text.chars();
    match chars.next() {
        Some(first) => first.to_uppercase().chain(chars).collect(),
        None => String::new(),
    }
}

/// A total's name as a chart's legend, an axis and a totals line write it, as the client does
/// (`totalHeading`): a sum by its column (`Planned`), the others with what they are (`Average
/// joints`, `Lowest price`, `Highest score`), a count as `Records`. `words` is the column's name
/// without its currency ([`words_of`]).
pub fn total_heading(agg: Agg, words: &str) -> String {
    match agg {
        Agg::Count => "Records".to_string(),
        Agg::Sum => heading(words),
        Agg::Avg => heading(&format!("average {words}")),
        Agg::Min => heading(&format!("lowest {words}")),
        Agg::Max => heading(&format!("highest {words}")),
    }
}

/// Column `c`'s name in a total's words: without the currency a number column's name carries
/// (`€ refunded` is `refunded`).
pub fn words_of(t: &Table, c: usize) -> String {
    let name = super::render::name_of(t, c);
    if super::render::ty_of(t, c) == &ColType::Number {
        if let Some(cur) = currency_of(name) {
            return cur.words;
        }
    }
    name.to_string()
}

// ------------------------------------------------------------------ writing a date

/// How a date is written: the reader's short form (`14 Jul 2026`), with the day of the week,
/// or as written.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum DateStyle {
    #[default]
    Short,
    Weekday,
    Iso,
}

/// `set dates weekday for due`: the style, and the columns it is for (lower case; none: every
/// one).
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct DateLook {
    pub style: DateStyle,
    pub only: Vec<String>,
}

/// A `set dates` value read, or `None` when it does not start with `short`, `weekday` or `iso`.
pub fn parse_dates(value: &str) -> Option<DateLook> {
    let v = value.trim();
    let word_end = v.find(|c: char| !c.is_ascii_alphabetic()).unwrap_or(v.len());
    let word = v.get(..word_end)?.to_ascii_lowercase();
    let style = match word.as_str() {
        "short" => DateStyle::Short,
        "weekday" => DateStyle::Weekday,
        "iso" => DateStyle::Iso,
        _ => return None,
    };
    let rest = v.get(word_end..)?;
    let mut only = Vec::new();
    if !rest.is_empty() {
        // ` for a, b`: the word, then spaces, `for`, spaces and the names.
        let after = rest.trim_start();
        let lead = rest.len() - after.len();
        let names = (lead > 0)
            .then(|| after.get(..3).filter(|w| w.eq_ignore_ascii_case("for")).and(after.get(3..)))
            .flatten()
            .filter(|n| n.starts_with(char::is_whitespace) && !n.trim().is_empty())?;
        for n in names.split(',') {
            let n = n.trim();
            let n = n.strip_prefix('"').and_then(|x| x.strip_suffix('"')).unwrap_or(n).to_lowercase();
            if !n.is_empty() {
                only.push(n);
            }
        }
    }
    Some(DateLook { style, only })
}

/// The style for a column named `name`.
pub fn style_for(look: &DateLook, name: &str) -> DateStyle {
    if !look.only.is_empty() && !look.only.contains(&name.trim().to_lowercase()) {
        DateStyle::Short
    } else {
        look.style
    }
}

const MONTHS: [&str; 12] =
    ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS: [&str; 7] = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/// A date cell as a reader reads it: `2026-07-14` as `14 Jul 2026` (`Jul 14, 2026` for `us`),
/// `2026-07-14 09:30` as `14 Jul 2026, 09:30`. Text that is not a date, and every date in the
/// `iso` style, is given back as it is.
pub fn say_date(text: &str, style: DateStyle, us: bool) -> String {
    let v = text.trim();
    let parsed = if style == DateStyle::Iso { None } else { DateVal::parse(v) };
    let Some(d) = parsed else { return text.to_string() };
    let (y, m, day) = d.ymd;
    // As `Intl` writes them in English: British English shortens September to `Sept`.
    let month = if m == 9 && !us {
        "Sept"
    } else {
        MONTHS.get((m as usize).saturating_sub(1)).copied().unwrap_or("")
    };
    let mut out = String::new();
    if style == DateStyle::Weekday {
        let n = super::types::days_from_civil(y, m, day);
        out.push_str(DAYS.get((n + 4).rem_euclid(7) as usize).copied().unwrap_or(""));
        out.push_str(", ");
    }
    let _ = if us { write!(out, "{month} {day}, {y}") } else { write!(out, "{day} {month} {y}") };
    // A time is shown as written: it is the writer's clock, not one to convert.
    if d.has_time {
        if let Some(time) = time_of(v) {
            out.push_str(", ");
            out.push_str(time);
        }
    }
    out
}

/// The first `HH:MM` after a `T` or a space.
fn time_of(v: &str) -> Option<&str> {
    let b = v.as_bytes();
    (0..b.len()).find_map(|i| {
        let sep = matches!(b.get(i), Some(b'T' | b' '));
        let digits = |k: usize| b.get(i + k).is_some_and(u8::is_ascii_digit);
        (sep && digits(1) && digits(2) && b.get(i + 3) == Some(&b':') && digits(4) && digits(5))
            .then(|| v.get(i + 1..i + 6))
            .flatten()
    })
}

// ------------------------------------------------------------------ a page's settings

/// What the document says about figures and dates: `set currency`, `set dates` and `set lang`.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct PageLook {
    pub currency: Option<DocCurrency>,
    pub dates: DateLook,
    /// Month before day (`Jul 14, 2026`): the document's language is US English.
    pub us: bool,
}

impl PageLook {
    /// From the document's `set` values (the last of a key wins).
    pub fn from_settings(values: &[(String, String)]) -> PageLook {
        let get = |key: &str| values.iter().rev().find(|(k, _)| k == key).map(|(_, v)| v.as_str());
        let lang = get("lang").unwrap_or("").trim().to_ascii_lowercase().replace('_', "-");
        PageLook {
            currency: get("currency").and_then(parse_currency),
            dates: get("dates").and_then(parse_dates).unwrap_or_default(),
            us: lang == "en-us" || lang.starts_with("en-us-"),
        }
    }
}

/// How each column of a table writes its figures and dates on a page.
pub struct Figures {
    looks: Vec<NumberLook>,
    dates: Vec<DateStyle>,
    us: bool,
}

impl Figures {
    /// The looks of `t`'s columns, from every record (not only those a view shows).
    pub fn new(t: &Table, page: &PageLook) -> Figures {
        let cols: Vec<MoneyCol<'_>> = t
            .columns
            .iter()
            .map(|c| MoneyCol {
                name: &c.name,
                number: c.ty == ColType::Number,
                calc: c.calc.as_ref().map(|x| x.text.as_str()),
            })
            .collect();
        let money = page.currency.as_ref().map(|cur| (cur.sign.as_str(), money_columns(&cols, cur)));
        let looks = t
            .columns
            .iter()
            .enumerate()
            .map(|(i, c)| {
                if c.ty != ColType::Number {
                    return NumberLook::default();
                }
                let sign = money.as_ref().filter(|(_, m)| m.get(i) == Some(&true)).map_or("", |(s, _)| *s);
                number_look(&c.name, t.records.iter().map(|r| t.cell(r, i)), sign)
            })
            .collect();
        let dates = t.columns.iter().map(|c| style_for(&page.dates, &c.name)).collect();
        Figures { looks, dates, us: page.us }
    }

    /// How column `c`'s figures are written.
    pub fn look(&self, c: usize) -> NumberLook {
        self.looks.get(c).cloned().unwrap_or_default()
    }

    /// A number cell of column `c`, grouped and with its currency.
    pub fn number(&self, c: usize, text: &str) -> String {
        say_number(text, &self.look(c), None)
    }

    /// A date cell of column `c`, as the document's `set dates` says.
    pub fn date(&self, c: usize, text: &str) -> String {
        say_date(text, self.dates.get(c).copied().unwrap_or_default(), self.us)
    }

    /// A day as a view writes its dates (the reader's short form).
    pub fn day(&self, text: &str) -> String {
        say_date(text, DateStyle::Short, self.us)
    }

    /// A total `v` of column `c`: grouped, with the column's currency.
    pub fn total(&self, t: &Table, agg: Agg, c: Option<usize>, v: &str) -> String {
        match c {
            Some(c) if agg != Agg::Count && super::render::ty_of(t, c) == &ColType::Number => {
                say_number(v, &self.look(c), Some(agg))
            }
            _ => v.to_string(),
        }
    }

    /// A total of column `c` as a totals line writes it: its name as a heading, then the figure
    /// (`Amount £1,009.55`, `Average amount £1,077.45`).
    pub fn total_words(&self, t: &Table, agg: Agg, c: usize, v: &str) -> String {
        format!("{} {}", total_heading(agg, &words_of(t, c)), self.total(t, agg, Some(c), v))
    }

    /// A value of column `c` as a line of text shows it: a number grouped, with its currency; a
    /// date as a reader writes it; anything else, or a value that does not fit, as written.
    pub fn text(&self, t: &Table, c: usize, value: &str) -> String {
        let v = value.trim();
        let ty = super::render::ty_of(t, c);
        if v.is_empty() || !super::filter::fits(ty, v) {
            return value.to_string();
        }
        match ty {
            ColType::Number => self.number(c, v),
            ColType::Date => self.date(c, v),
            _ => value.to_string(),
        }
    }

    /// The sign every one of `cols`'s figures carries, when they share one; else empty.
    pub fn shared_sign(&self, cols: &[Option<usize>], t: &Table) -> String {
        let mut signs: Vec<String> = Vec::new();
        for c in cols {
            let sign = match c {
                Some(c) if super::render::ty_of(t, *c) == &ColType::Number => self.look(*c).sign,
                _ => String::new(),
            };
            if !signs.contains(&sign) {
                signs.push(sign);
            }
        }
        match signs.as_slice() {
            [one] => one.clone(),
            _ => String::new(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn look(name: &str, values: &[&str]) -> NumberLook {
        number_look(name, values.iter().copied(), "")
    }

    #[test]
    fn a_column_name_carries_a_currency() {
        let c = |n: &str| currency_of(n).map(|c| (c.sign, c.words));
        assert_eq!(c("€ refunded"), Some(("€".into(), "refunded".into())));
        assert_eq!(c("amount £"), Some(("£".into(), "amount".into())));
        assert_eq!(c("price (£)"), Some(("£".into(), "price".into())));
        assert_eq!(c("cost (CHF)"), Some(("CHF".into(), "cost".into())));
        assert_eq!(c("fare in $"), Some(("$".into(), "fare".into())));
        assert_eq!(c("fare in$"), Some(("$".into(), "fare in".into())));
        assert_eq!(c("£"), Some(("£".into(), "£".into())));
        assert_eq!(c("in $"), Some(("$".into(), "in".into())));
        for plain in ["amount", "still to pay", "orders (all)", "price per kg", "x (A£)"] {
            assert_eq!(c(plain), None, "{plain}");
        }
    }

    #[test]
    fn a_figure_is_grouped_and_carries_its_currency() {
        let plain = look("amount", &["1095.00", "18.65", "96.4"]);
        assert_eq!(plain, NumberLook { sign: String::new(), places: 2, pence: true, group: true });
        assert_eq!(say_number("3241.5", &plain, Some(Agg::Sum)), "3,241.50");
        assert_eq!(say_number("96.4", &plain, None), "96.4");
        assert_eq!(say_number("n/a", &plain, None), "n/a");
        assert_eq!(say_number("-1500", &look("n", &["-1500"]), None), "-1,500");
        let whole = look("revenue €", &["12", "3572"]);
        assert_eq!(say_number("12500", &whole, Some(Agg::Sum)), "€12,500");
        assert_eq!(say_number("162.3636", &whole, Some(Agg::Avg)), "€162.36");
        assert_eq!(say_number("-82.57", &look("left (£)", &["1.10"]), Some(Agg::Sum)), "-£82.57");
        assert_eq!(say_number("1200", &look("cost (CHF)", &["1200", "45"]), None), "CHF 1,200");
        let years = look("year", &["1998", "2026"]);
        assert!(!years.group);
        assert_eq!(say_number("2026", &years, None), "2026");
        assert_eq!(say_number("4024", &years, Some(Agg::Sum)), "4,024");
        assert_eq!(say_count(13750), "13,750");
    }

    #[test]
    fn the_document_currency_names_columns() {
        let cur = parse_currency("chf with rate, Day Rate without deposit").unwrap();
        assert_eq!(cur.sign, "CHF");
        assert_eq!(cur.with, vec!["rate", "day rate"]);
        assert_eq!(cur.without, vec!["deposit"]);
        for bad in ["", "pounds", "12", "££"] {
            assert_eq!(parse_currency(bad), None, "{bad}");
        }
        let cols = |header: &str| -> Vec<(String, Option<String>)> {
            header
                .split(", ")
                .map(|h| match h.split_once(" = ") {
                    Some((n, c)) => (n.to_string(), Some(c.to_string())),
                    None => (h.to_string(), None),
                })
                .collect()
        };
        let names = |header: &str, set: &str| -> Vec<String> {
            let c = cols(header);
            let mc: Vec<MoneyCol<'_>> =
                c.iter().map(|(n, calc)| MoneyCol { name: n, number: true, calc: calc.as_deref() }).collect();
            let m = money_columns(&mc, &parse_currency(set).unwrap());
            c.iter().zip(m).filter(|(_, m)| *m).map(|((n, _), _)| n.clone()).collect()
        };
        assert_eq!(
            names("planned, billed = sum(bills.amount), spent = sum(bills.cleared), still to pay = sum(bills.unpaid), left = planned - sum(bills.amount)", "£"),
            ["planned", "billed", "spent", "still to pay", "left"]
        );
        assert_eq!(
            names("qty, price, cost, revenue = qty * price, margin = qty * (price - cost), orders = 1", "£"),
            ["price", "cost", "revenue", "margin"]
        );
        assert!(names("hours, rate, total = hours * rate, year, attempts, share %", "£").is_empty());
        assert_eq!(names("hours, rate, total = hours * rate", "£ with rate"), ["rate", "total"]);
        assert_eq!(names("amount, tips", "£ without tips"), ["amount"]);
        assert_eq!(names("€ refunded, amount", "£"), ["amount"]);
        assert_eq!(names("note = concat('amount'; 'x'), n = 'it''s' & amount", "£"), Vec::<String>::new());
    }

    #[test]
    fn dates_read_in_the_short_form() {
        assert_eq!(say_date("2026-07-14", DateStyle::Short, false), "14 Jul 2026");
        assert_eq!(say_date("2026-09-01", DateStyle::Short, false), "1 Sept 2026");
        assert_eq!(say_date("2026-09-01", DateStyle::Short, true), "Sep 1, 2026");
        assert_eq!(say_date("2026-07-14", DateStyle::Weekday, false), "Tue, 14 Jul 2026");
        assert_eq!(say_date("2026-07-14", DateStyle::Short, true), "Jul 14, 2026");
        assert_eq!(say_date("2026-07-14", DateStyle::Weekday, true), "Tue, Jul 14, 2026");
        assert_eq!(say_date("2026-07-14 09:30", DateStyle::Short, false), "14 Jul 2026, 09:30");
        assert_eq!(say_date("2026-07-14", DateStyle::Iso, false), "2026-07-14");
        assert_eq!(say_date("soon", DateStyle::Short, false), "soon");
        assert_eq!(
            parse_dates("weekday for due, \"Start\""),
            Some(DateLook { style: DateStyle::Weekday, only: vec!["due".into(), "start".into()] })
        );
        assert_eq!(parse_dates("ISO"), Some(DateLook { style: DateStyle::Iso, only: vec![] }));
        assert_eq!(parse_dates("long"), None);
        assert_eq!(parse_dates("shortly"), None);
    }
}
