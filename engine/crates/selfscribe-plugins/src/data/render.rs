//! What a view draws (D82): static HTML for every renderer, plus the JSON payload of every
//! record for the client half.

use super::figures::{say_count, words_of, Figures, PageLook};
use super::filter::{eval, fits, order, Expr};
use super::looks::{self, Look, Rule};
use super::spec::{Agg, FormLine, Kind, Spec};
use super::table::{items, Cell, Format, Record, Table};
use super::types::{days_from_civil, parse_bool, rating_of, ColType, DateVal, Dec};
use selfscribe_core::render::html::{push_escaped_attr, push_escaped_text, push_open_tag};
use selfscribe_core::{Span, Str};
use std::cmp::Ordering;
use std::fmt::Write as _;

/// At most this many records are drawn statically (D82).
pub const MAX_STATIC_ROWS: usize = 1000;

/// Where the records came from, for the payload.
pub struct Source<'a> {
    /// The query's own name, when the records are another source's (D155): `name` is then
    /// that source, where edits go.
    pub query: Option<&'a str>,
    pub name: Option<&'a str>,
    pub file: Option<&'a str>,
    pub format: Format,
    pub body: Span,
    pub view: Span,
}

/// The view as it will be drawn: the kind and key column after the D80 fallbacks.
pub struct Plan {
    pub kind: Kind,
    pub by: Option<usize>,
    /// The end of a range (calendar and gantt, D104).
    pub to: Option<usize>,
    pub group: Option<usize>,
}

/// The rule's classes and attributes for the root element.
pub struct Wrapper<'a> {
    pub classes: &'a [String],
    pub attrs: &'a [(Str, Str)],
}

fn esc(out: &mut String, s: &str) {
    push_escaped_text(out, s);
}

fn records(n: usize) -> String {
    if n == 1 {
        "1 record".to_string()
    } else {
        format!("{n} records")
    }
}

fn empty(c: &str) -> bool {
    c.trim().is_empty()
}

/// A cell's place in a sort (D80), computed once per record.
#[derive(PartialEq, Eq, PartialOrd, Ord)]
enum Key {
    /// A value that fits its column.
    Good(Typed),
    /// A value that does not fit: by text.
    Bad(String, String),
    Empty,
}

#[derive(PartialEq, Eq, PartialOrd, Ord)]
enum Typed {
    Num(Dec),
    Date(i64),
    Bool(bool),
    Choice(usize),
    Text(String, String),
}

fn sort_key(ty: &ColType, v: &str) -> Key {
    let v = v.trim();
    if v.is_empty() {
        return Key::Empty;
    }
    let typed = match ty {
        ColType::Number => Dec::parse(v).map(Typed::Num),
        ColType::Date => DateVal::parse(v).map(|d| Typed::Date(d.key)),
        ColType::Bool | ColType::Toggle => parse_bool(v).map(Typed::Bool),
        ColType::Rating(_) => rating_of(v).and_then(|n| Dec::parse(&n.to_string())).map(Typed::Num),
        ColType::Choice(values) => values.iter().position(|x| x == v).map(Typed::Choice),
        ColType::Url if !fits(ty, v) => None,
        ColType::Text | ColType::List | ColType::Url | ColType::Suggest(_) | ColType::Signature => {
            Some(Typed::Text(v.to_lowercase(), v.to_string()))
        }
    };
    typed.map_or_else(|| Key::Bad(v.to_lowercase(), v.to_string()), Key::Good)
}

/// Sorts records by the view's keys: typed values, then bad cells by text, empty last (D80).
fn sort_rows(t: &Table, rows: &mut [&Record], keys: &[(usize, bool)]) {
    if keys.is_empty() {
        return;
    }
    let mut keyed: Vec<(Vec<Key>, &Record)> = rows
        .iter()
        .map(|r| (keys.iter().map(|&(c, _)| sort_key(ty_of(t, c), t.cell(r, c))).collect(), *r))
        .collect();
    keyed.sort_by(|(a, _), (b, _)| {
        for (k, (x, y)) in a.iter().zip(b).enumerate() {
            let desc = keys.get(k).is_some_and(|(_, d)| *d);
            let o = match (x, y) {
                (Key::Good(p), Key::Good(q)) if desc => q.cmp(p),
                (Key::Bad(..), Key::Bad(..)) if desc => y.cmp(x),
                _ => x.cmp(y),
            };
            if o != Ordering::Equal {
                return o;
            }
        }
        Ordering::Equal
    });
    for (slot, (_, r)) in rows.iter_mut().zip(keyed) {
        *slot = r;
    }
}

/// The records a view shows, in order: filtered, searched and sorted (not yet paged).
pub fn rows<'t>(
    t: &'t Table,
    spec: &Spec,
    shown: &[usize],
    today: Option<DateVal>,
    off: &[i64],
) -> Vec<&'t Record> {
    let search = spec.search.as_ref().map(|s| s.to_lowercase()).filter(|s| !s.is_empty());
    let mut out: Vec<&Record> = t
        .records
        .iter()
        .filter(|r| {
            spec.filter.as_ref().is_none_or_all(|f| f.terms.iter().all(|(_, e)| eval(e, r, t, today, off)))
        })
        .filter(|r| {
            search
                .as_ref()
                .map_or(true, |s| shown.iter().any(|&c| t.cell(r, c).to_lowercase().contains(s.as_str())))
        })
        .collect();
    sort_rows(t, &mut out, &spec.sort);
    out
}

trait AllOr<T> {
    fn is_none_or_all(&self, f: impl FnOnce(&T) -> bool) -> bool;
}

impl<T> AllOr<T> for Option<&T> {
    fn is_none_or_all(&self, f: impl FnOnce(&T) -> bool) -> bool {
        match self {
            None => true,
            Some(x) => f(x),
        }
    }
}

/// One cell as HTML (D82): a number grouped, with its currency, and a date in the reader's
/// short form, as the client writes them (`figures`).
fn cell_html(out: &mut String, fig: &Figures, t: &Table, c: usize, cell: Option<&Cell>) {
    let Some(cell) = cell else { return };
    let ty = ty_of(t, c);
    let v = cell.text.trim();
    if v.is_empty() {
        return;
    }
    if cell.bad {
        out.push_str("<span class=\"self-bad\">");
        esc(out, v);
        out.push_str("</span>");
        return;
    }
    match ty {
        ColType::Text | ColType::Suggest(_) => esc(out, &cell.text),
        ColType::Number => esc(out, &fig.number(c, v)),
        ColType::Rating(max) => {
            let n = rating_of(v).unwrap_or(0).min(u32::from(*max));
            let _ = write!(out, "<span class=\"self-rating\" role=\"img\" aria-label=\"{n} of {max}\">");
            for k in 0..u32::from(*max) {
                out.push_str(if k < n {
                    "<span class=\"self-star self-on\">★</span>"
                } else {
                    "<span class=\"self-star\">☆</span>"
                });
            }
            out.push_str("</span>");
        }
        ColType::Toggle => {
            out.push_str(if parse_bool(v) == Some(true) {
                "<input type=\"checkbox\" class=\"self-switch\" role=\"switch\" checked disabled>"
            } else {
                "<input type=\"checkbox\" class=\"self-switch\" role=\"switch\" disabled>"
            });
        }
        ColType::Date => {
            out.push_str("<time datetime=\"");
            push_escaped_attr(out, v);
            out.push_str("\">");
            esc(out, &fig.date(c, v));
            out.push_str("</time>");
        }
        ColType::Bool => {
            out.push_str(if parse_bool(v) == Some(true) {
                "<input type=\"checkbox\" checked disabled>"
            } else {
                "<input type=\"checkbox\" disabled>"
            });
        }
        ColType::Choice(_) => chip(out, v),
        ColType::List => {
            for (i, item) in items(v).into_iter().enumerate() {
                if i > 0 {
                    out.push(' ');
                }
                chip(out, item);
            }
        }
        // A signature (D258) is drawn small with its date; a cell not in its shape is bad above.
        ColType::Signature => match super::sign::parse(v) {
            Some(sig) => super::sign::draw(out, &sig),
            None => esc(out, v),
        },
        ColType::Url => {
            out.push_str("<a href=\"");
            push_escaped_attr(out, v);
            out.push_str("\">");
            // An address or a number reads without its scheme (D100).
            esc(out, url_text(v));
            out.push_str("</a>");
        }
    }
}

/// The text of a `url` cell's link: the value without a `mailto:` or `tel:` scheme (D100).
fn url_text(v: &str) -> &str {
    let t = v.trim_start();
    for scheme in ["mailto:", "tel:"] {
        if t.len() >= scheme.len() && t.get(..scheme.len()).is_some_and(|s| s.eq_ignore_ascii_case(scheme)) {
            return t.get(scheme.len()..).unwrap_or(t);
        }
    }
    v
}

fn chip(out: &mut String, v: &str) {
    out.push_str("<span class=\"self-chip\">");
    esc(out, v);
    out.push_str("</span>");
}

pub(super) fn ty_of(t: &Table, c: usize) -> &ColType {
    t.columns.get(c).map_or(&ColType::Text, |col| &col.ty)
}

pub(super) fn name_of(t: &Table, c: usize) -> &str {
    t.columns.get(c).map_or("", |col| col.name.as_str())
}

/// Groups of `rows` by column `c` (D82): choices in order (all of them when `all_choices`),
/// then other values in order of appearance, then `(none)`.
pub(super) fn groups<'r>(
    t: &Table,
    rows: &[&'r Record],
    c: usize,
    all_choices: bool,
) -> Vec<(String, Vec<&'r Record>)> {
    let mut out: Vec<(String, Vec<&Record>)> = Vec::new();
    if let ColType::Choice(values) = ty_of(t, c) {
        for v in values {
            out.push((v.clone(), Vec::new()));
        }
    }
    let mut none: Vec<&Record> = Vec::new();
    for r in rows {
        let v = t.cell(r, c).trim();
        if v.is_empty() {
            none.push(r);
            continue;
        }
        match out.iter_mut().find(|(k, _)| k == v) {
            Some((_, list)) => list.push(r),
            None => out.push((v.to_string(), vec![r])),
        }
    }
    if !all_choices {
        out.retain(|(_, list)| !list.is_empty());
    }
    if !none.is_empty() {
        out.push((String::new(), none));
    }
    out
}

fn group_title(out: &mut String, label: &str, n: usize) {
    out.push_str("<p class=\"self-group-title\">");
    esc(out, label);
    let _ = write!(out, " <span class=\"self-count\">{n}</span></p>");
}

/// What draws a record: the table, how its figures read, and the view's highlights (D259).
struct Draw<'a> {
    t: &'a Table,
    fig: &'a Figures,
    rules: &'a [Rule],
    today: Option<DateVal>,
    off: &'a [i64],
}

impl Draw<'_> {
    /// A group's heading: its value as a cell shows it, or `(none)`.
    fn group_label(&self, c: usize, label: &str) -> String {
        if label.is_empty() {
            "(none)".to_string()
        } else {
            self.fig.text(self.t, c, label)
        }
    }

    fn look(&self, r: &Record, cell: Option<usize>) -> Look {
        if self.rules.is_empty() {
            return Look::default();
        }
        looks::look_of(self.rules, r, self.t, self.today, self.off, cell)
    }

    fn cell(&self, out: &mut String, r: &Record, c: usize) {
        cell_html(out, self.fig, self.t, c, r.cells.get(c));
    }

    fn card(&self, out: &mut String, r: &Record, shown: &[usize], skip: Option<usize>) {
        let t = self.t;
        let look = self.look(r, None);
        out.push_str("<article");
        look.attrs(out, "self-card");
        out.push_str("><p class=\"self-card-title\">");
        if look.mark {
            out.push_str(looks::MARK);
        }
        if let Some(&first) = shown.first() {
            self.cell(out, r, first);
        }
        out.push_str("</p>");
        let rest: Vec<usize> =
            shown.iter().skip(1).copied().filter(|&c| Some(c) != skip && !empty(t.cell(r, c))).collect();
        if !rest.is_empty() {
            out.push_str("<dl>");
            for c in rest {
                out.push_str("<dt>");
                esc(out, name_of(t, c));
                out.push_str("</dt><dd>");
                self.cell(out, r, c);
                out.push_str("</dd>");
            }
            out.push_str("</dl>");
        }
        out.push_str("</article>");
    }

    fn list_item(&self, out: &mut String, r: &Record, shown: &[usize]) {
        let t = self.t;
        let look = self.look(r, None);
        out.push_str("<li");
        look.attrs(out, "");
        out.push_str("><span class=\"self-card-title\">");
        if look.mark {
            out.push_str(looks::MARK);
        }
        if let Some(&first) = shown.first() {
            self.cell(out, r, first);
        }
        out.push_str("</span>");
        let rest: Vec<usize> = shown.iter().skip(1).copied().filter(|&c| !empty(t.cell(r, c))).collect();
        if !rest.is_empty() {
            out.push_str(" <span class=\"self-meta\">");
            for (i, c) in rest.into_iter().enumerate() {
                if i > 0 {
                    out.push_str(" · ");
                }
                self.cell(out, r, c);
            }
            out.push_str("</span>");
        }
        out.push_str("</li>");
    }

    fn table_row(&self, out: &mut String, r: &Record, shown: &[usize]) {
        let look = self.look(r, None);
        out.push_str("<tr");
        look.attrs(out, "");
        out.push('>');
        for (k, &c) in shown.iter().enumerate() {
            out.push_str("<td");
            // A cell nobody types in (worked out, or read only) reads quieter, as the client's.
            let fixed = self.t.columns.get(c).is_some_and(|col| col.calc.is_some() || col.rules.readonly);
            let base = match (num_class(self.t, c), fixed) {
                ("", true) => "self-calc",
                (_, true) => "self-num self-calc",
                (n, false) => n,
            };
            if looks::has_cell_rule(self.rules, c) {
                self.look(r, Some(c)).attrs(out, base);
            } else if !base.is_empty() {
                let _ = write!(out, " class=\"{base}\"");
            }
            out.push('>');
            if k == 0 && look.mark {
                out.push_str(looks::MARK);
            }
            self.cell(out, r, c);
            out.push_str("</td>");
        }
        out.push_str("</tr>");
    }
}

fn num_class(t: &Table, c: usize) -> &'static str {
    if matches!(ty_of(t, c), ColType::Number) {
        "self-num"
    } else {
        ""
    }
}

fn num_attr(t: &Table, c: usize) -> &'static str {
    if matches!(ty_of(t, c), ColType::Number) {
        " class=\"self-num\""
    } else {
        ""
    }
}

/// The value of one total over `rows` (D82), or `None` when it has no values.
pub(super) fn total(t: &Table, rows: &[&Record], agg: Agg, c: Option<usize>) -> Option<String> {
    if agg == Agg::Count {
        return Some(records(rows.len()));
    }
    let c = c?;
    let ty = ty_of(t, c);
    // A rating counts its stars (`★★★` is 3).
    let owned: Vec<String> = rows
        .iter()
        .map(|r| t.cell(r, c).trim())
        .filter(|v| !v.is_empty() && fits(ty, v))
        .map(|v| {
            if matches!(ty, ColType::Rating(_)) {
                rating_of(v).map_or_else(|| v.to_string(), |n| n.to_string())
            } else {
                v.to_string()
            }
        })
        .collect();
    let cells: Vec<&str> = owned.iter().map(String::as_str).collect();
    match agg {
        Agg::Sum => Some(Dec::sum(&cells.iter().filter_map(|v| Dec::parse(v)).collect::<Vec<_>>()).to_text()),
        Agg::Avg => {
            Dec::avg(&cells.iter().filter_map(|v| Dec::parse(v)).collect::<Vec<_>>()).map(Dec::to_text)
        }
        _ => {
            let pick = cells.iter().copied().reduce(|a, b| {
                let o = order(ty, b, a);
                let better = if agg == Agg::Min { o == Ordering::Less } else { o == Ordering::Greater };
                if better {
                    b
                } else {
                    a
                }
            });
            pick.map(str::to_string)
        }
    }
}

/// The totals as words under a view (`Amount £1,009.55 · 5 records`), as the client's foot
/// writes them: the column's name as a heading, without its currency, the figure grouped and
/// with it.
fn totals_line(
    t: &Table,
    spec: &Spec,
    all: &[&Record],
    fig: &Figures,
    only: impl Fn(Option<usize>) -> bool,
) -> Vec<String> {
    let mut parts = Vec::new();
    for &(agg, c) in &spec.totals {
        if !only(c) {
            continue;
        }
        let Some(v) = total(t, all, agg, c) else { continue };
        match c {
            None => parts.push(v),
            Some(c) => parts.push(fig.total_words(t, agg, c, &v)),
        }
    }
    parts
}

/// A table's totals row (D82): each total under its column, a count under the first, and
/// `Total` in the first column when it holds none of its own. A sum is a bare figure, as on an
/// invoice; another total says what it is (`avg 12.50`).
fn totals_row(out: &mut String, t: &Table, spec: &Spec, all: &[&Record], fig: &Figures, shown: &[usize]) {
    let mut cells: Vec<Vec<String>> = shown.iter().map(|_| Vec::new()).collect();
    for &(agg, c) in &spec.totals {
        if c.is_none() {
            if let (Some(v), Some(first)) = (total(t, all, agg, None), cells.first_mut()) {
                first.push(v);
            }
        }
    }
    for (k, &col) in shown.iter().enumerate() {
        for &(agg, c) in &spec.totals {
            if c != Some(col) {
                continue;
            }
            let Some(v) = total(t, all, agg, c) else { continue };
            let v = fig.total(t, agg, c, &v);
            if let Some(cell) = cells.get_mut(k) {
                cell.push(if agg == Agg::Sum { v } else { format!("{} {v}", agg.name()) });
            }
        }
    }
    let any = cells.iter().any(|c| !c.is_empty());
    out.push_str("<tfoot><tr>");
    for (k, (&c, parts)) in shown.iter().zip(&cells).enumerate() {
        if k == 0 && parts.is_empty() && any {
            out.push_str("<td class=\"self-total-label\">Total</td>");
            continue;
        }
        let _ = write!(out, "<td{}>", num_attr(t, c));
        esc(out, &parts.join(" · "));
        out.push_str("</td>");
    }
    out.push_str("</tr></tfoot>");
}

/// A group's line in a table: how many records, and its totals (`6 · Amount £1,455.25`).
fn group_meta(t: &Table, spec: &Spec, list: &[&Record], fig: &Figures) -> String {
    let mut parts = vec![list.len().to_string()];
    for &(agg, c) in &spec.totals {
        let Some(col) = c.filter(|_| agg != Agg::Count) else { continue };
        if let Some(v) = total(t, list, agg, c) {
            parts.push(fig.total_words(t, agg, col, &v));
        }
    }
    parts.join(" · ")
}

/// Tiles (D186), as the client draws them: the run of days a yes/no column was yes and the last
/// two weeks as bars, each yes/no column shown as a share with a ring, and each total as a large
/// figure. With none of those, how many records.
fn tiles(
    out: &mut String,
    t: &Table,
    spec: &Spec,
    fig: &Figures,
    shown: &[usize],
    rows: &[&Record],
    today: Option<DateVal>,
) {
    let mut tiles: Vec<String> = Vec::new();
    let bools: Vec<usize> = shown.iter().copied().filter(|&c| ty_of(t, c).is_bool()).collect();
    let date = t.columns.iter().position(|c| c.ty == ColType::Date);
    if let (Some(date), Some(&first)) = (date, bools.first()) {
        tiles.push(streak(t, rows, date, first, fig, today));
    }
    let n = rows.len();
    for &c in &bools {
        let yes = rows.iter().filter(|r| parse_bool(t.cell(r, c)) == Some(true)).count();
        let share = if n == 0 { 0.0 } else { yes as f64 / n as f64 };
        let caption = format!("{}: {} of {}", name_of(t, c), say_count(yes), say_count(n));
        tiles.push(tile(&format!("{}%", (share * 100.0).round()), &caption, Some(share), ""));
    }
    let count_words = if n == 1 { "record" } else { "records" };
    for &(agg, c) in &spec.totals {
        let Some(col) = c.filter(|_| agg != Agg::Count) else {
            tiles.push(tile(&say_count(n), count_words, None, ""));
            continue;
        };
        let v = total(t, rows, agg, c).map_or_else(|| "–".to_string(), |v| fig.total(t, agg, c, &v));
        let name = words_of(t, col);
        let caption = if agg == Agg::Sum { name } else { format!("{} {name}", agg.name()) };
        tiles.push(tile(&v, &caption, None, ""));
    }
    if tiles.is_empty() {
        tiles.push(tile(&say_count(n), count_words, None, ""));
    }
    out.push_str("<div class=\"self-stats\">");
    for s in tiles {
        out.push_str(&s);
    }
    out.push_str("</div>");
}

/// One tile: a large figure and its caption, a ring that fills with `ring` (a share), and
/// `more` (bars) under them.
fn tile(figure: &str, caption: &str, ring: Option<f64>, more: &str) -> String {
    let mut s = String::new();
    s.push_str(if ring.is_some() {
        "<div class=\"self-stat self-has-ring\">"
    } else {
        "<div class=\"self-stat\">"
    });
    s.push_str("<strong class=\"self-stat-figure\">");
    esc(&mut s, figure);
    s.push_str("</strong><span class=\"self-stat-caption\">");
    esc(&mut s, caption);
    s.push_str("</span>");
    if let Some(share) = ring {
        // A ring that fills with the share: the figure at a glance, before it is read.
        let round = 2.0 * std::f64::consts::PI * 18.0;
        let _ = write!(
            s,
            "<svg class=\"self-stat-ring\" viewBox=\"0 0 44 44\" aria-hidden=\"true\"><circle class=\"self-stat-ring-track\" cx=\"22\" cy=\"22\" r=\"18\"></circle><circle class=\"self-stat-ring-fill\" cx=\"22\" cy=\"22\" r=\"18\" stroke-dasharray=\"{:.2} {round:.2}\"></circle></svg>",
            share.clamp(0.0, 1.0) * round
        );
    }
    s.push_str(more);
    s.push_str("</div>");
    s
}

/// The tile of days in a row every record was yes, with the last two weeks as bars. The days
/// end today while a record falls in them, else on the latest record, and the caption says so.
fn streak(
    t: &Table,
    rows: &[&Record],
    date: usize,
    yes_col: usize,
    fig: &Figures,
    today: Option<DateVal>,
) -> String {
    // Per day: every record yes, and how many of how many.
    let mut days: Vec<(i64, bool, usize, usize)> = Vec::new();
    for r in rows {
        let Some(d) = DateVal::parse(t.cell(r, date)) else { continue };
        let day = days_from_civil(d.ymd.0, d.ymd.1, d.ymd.2);
        let yes = parse_bool(t.cell(r, yes_col)) == Some(true);
        match days.iter_mut().find(|x| x.0 == day) {
            Some(x) => {
                x.1 &= yes;
                x.2 += usize::from(yes);
                x.3 += 1;
            }
            None => days.push((day, yes, usize::from(yes), 1)),
        }
    }
    let now = today.map(|d| days_from_civil(d.ymd.0, d.ymd.1, d.ymd.2));
    let latest = days.iter().map(|x| x.0).max();
    let end = match (now, latest) {
        (Some(n), _) if days.iter().any(|x| x.0 <= n && x.0 > n - 14) => n,
        (_, Some(l)) => l,
        (Some(n), None) => n,
        (None, None) => 0,
    };
    let until = if Some(end) == now { String::new() } else { format!(" to {}", fig.day(&iso(end))) };
    let all_yes = |day: i64| days.iter().any(|x| x.0 == day && x.1);
    // Today not finished yet does not break a run: it is counted from yesterday.
    let mut at = if Some(end) == now && !all_yes(end) { end - 1 } else { end };
    let mut run = 0usize;
    while all_yes(at) && run < 100_000 {
        run += 1;
        at -= 1;
    }
    let mut bars = String::new();
    let mut full = 0;
    for i in 0..14 {
        let day = end - 13 + i;
        let part = days.iter().find(|x| x.0 == day);
        let share = part.map_or(0.0, |x| if x.3 > 0 { x.2 as f64 / x.3 as f64 } else { 0.0 });
        if part.is_some() && (share - 1.0).abs() < f64::EPSILON {
            full += 1;
        }
        let height = if part.is_some() { (share * 22.0).round().max(2.0) } else { 1.0 };
        let class = match part {
            None => "self-stat-bar self-is-none",
            Some(_) if (share - 1.0).abs() < f64::EPSILON => "self-stat-bar self-is-full",
            Some(_) => "self-stat-bar",
        };
        let _ = write!(
            bars,
            "<rect class=\"{class}\" x=\"{}\" y=\"{}\" width=\"4\" height=\"{height}\" rx=\"1\"></rect>",
            i * 6,
            24.0 - height
        );
    }
    let label = if until.is_empty() { "The last 14 days".to_string() } else { format!("The 14 days{until}") };
    let mut svg =
        String::from("<svg class=\"self-stat-bars\" viewBox=\"0 0 84 24\" role=\"img\" aria-label=\"");
    push_escaped_attr(&mut svg, &format!("{label}: {full} complete"));
    svg.push_str("\">");
    svg.push_str(&bars);
    svg.push_str("</svg>");
    let caption = format!("{}{until}", if run == 1 { "day in a row" } else { "days in a row" });
    tile(&run.to_string(), &caption, None, &svg)
}

fn note(out: &mut String, text: &str) {
    out.push_str("<p class=\"self-view-note\">");
    esc(out, text);
    out.push_str("</p>");
}

pub(super) const MONTHS: [&str; 12] = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
];

/// A record's days: its start, and its end when `to` has a date on or after the start (D104).
/// Ranges longer than about ten years are cut there.
fn span_days(t: &Table, r: &Record, date: usize, to: Option<usize>) -> Option<(i64, i64)> {
    let start = DateVal::parse(t.cell(r, date))?;
    let a = days_from_civil(start.ymd.0, start.ymd.1, start.ymd.2);
    let b = to
        .and_then(|c| DateVal::parse(t.cell(r, c)))
        .map(|d| days_from_civil(d.ymd.0, d.ymd.1, d.ymd.2))
        .filter(|b| *b >= a)
        .map_or(a, |b| b.min(a + 3660));
    Some((a, b))
}

fn calendar(
    out: &mut String,
    t: &Table,
    rows: &[&Record],
    date: usize,
    to: Option<usize>,
    shown: &[usize],
) -> usize {
    let title = shown.iter().copied().find(|&c| c != date && Some(c) != to);
    let mut dated: Vec<((i64, i64), &Record)> = Vec::new();
    let mut undated = 0;
    for r in rows {
        match span_days(t, r, date, to) {
            Some(days) => dated.push((days, r)),
            None => undated += 1,
        }
    }
    // Lanes: a record keeps one line across its days, so a range reads as one bar.
    dated.sort_by_key(|((a, b), _)| (*a, std::cmp::Reverse(*b)));
    let mut ends: Vec<i64> = Vec::new();
    let mut lane: Vec<usize> = Vec::with_capacity(dated.len());
    for ((a, b), _) in &dated {
        let free = ends.iter().position(|e| e < a);
        let k = free.unwrap_or(ends.len());
        if k == ends.len() {
            ends.push(*b);
        } else if let Some(e) = ends.get_mut(k) {
            *e = *b;
        }
        lane.push(k);
    }
    // Every month a record touches.
    let mut months: Vec<(i32, u32)> = Vec::new();
    for ((a, b), _) in &dated {
        let (mut y, mut m, _) = civil_from_days(*a);
        let (ey, em, _) = civil_from_days(*b);
        let mut n = 0;
        while (y, m) <= (ey, em) && n < 36 {
            months.push((y, m));
            m += 1;
            if m > 12 {
                m = 1;
                y += 1;
            }
            n += 1;
        }
    }
    months.sort_unstable();
    months.dedup();
    out.push_str("<div class=\"self-calendar\">");
    for (y, m) in months {
        let name = MONTHS.get((m as usize).saturating_sub(1)).copied().unwrap_or("");
        let _ = write!(out, "<table class=\"self-cal\"><caption>{name} {y}</caption><thead><tr>");
        for d in ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] {
            let _ = write!(out, "<th>{d}</th>");
        }
        out.push_str("</tr></thead><tbody>");
        let first = days_from_civil(y, m, 1);
        let lead = (first + 3).rem_euclid(7) as u32;
        let days = super::types::days_in_month(y, m);
        let cells = (lead + days).div_ceil(7) * 7;
        for i in 0..cells {
            if i % 7 == 0 {
                out.push_str("<tr>");
            }
            if i < lead || i >= lead + days {
                out.push_str("<td></td>");
            } else {
                let d = i - lead + 1;
                let day = first + i64::from(d) - 1;
                let _ = write!(out, "<td><span class=\"self-day\">{d}</span>");
                // The records on this day, by index into `dated` (and `lane`).
                let here: Vec<usize> = (0..dated.len())
                    .filter(|&k| dated.get(k).is_some_and(|((a, b), _)| *a <= day && day <= *b))
                    .collect();
                let deepest = here.iter().map(|k| lane.get(*k).copied().unwrap_or(0)).max();
                for l in 0..deepest.map_or(0, |d| d + 1) {
                    let Some(((a, b), r)) =
                        here.iter().find(|k| lane.get(**k) == Some(&l)).and_then(|k| dated.get(*k))
                    else {
                        // An empty lane keeps the bars below it in line.
                        out.push_str("<span class=\"self-event self-event-gap\"></span>");
                        continue;
                    };
                    // A range is one bar across its days: a start, a middle and an end piece.
                    let piece = if a == b {
                        ""
                    } else if day == *a {
                        " self-event-start"
                    } else if day == *b {
                        " self-event-end"
                    } else {
                        " self-event-mid"
                    };
                    let _ = write!(out, "<span class=\"self-event{piece}\">");
                    // The title shows once per week row (and on the first day).
                    if let Some(c) = title {
                        if piece.is_empty() || day == *a || i % 7 == 0 || d == 1 {
                            esc(out, t.cell(r, c));
                        }
                    }
                    out.push_str("</span>");
                }
                out.push_str("</td>");
            }
            if i % 7 == 6 {
                out.push_str("</tr>");
            }
        }
        out.push_str("</tbody></table>");
    }
    out.push_str("</div>");
    undated
}

/// A civil date of a day number (days since 1970-01-01).
pub(super) fn civil_from_days(z: i64) -> (i32, u32, u32) {
    let z = z + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    (
        i32::try_from(y + i64::from(m <= 2)).unwrap_or(0),
        u32::try_from(m).unwrap_or(1),
        u32::try_from(d).unwrap_or(1),
    )
}

/// A gantt chart (D104): one row per record, a bar from its start to its end on a shared time
/// axis (a diamond for a record with one date), grouped by `group`, with month marks and today.
fn gantt(
    out: &mut String,
    t: &Table,
    rows: &[&Record],
    plan: &Plan,
    shown: &[usize],
    today: Option<DateVal>,
) -> usize {
    let date = plan.by.unwrap_or(0);
    let title = shown.iter().copied().find(|&c| c != date && Some(c) != plan.to && Some(c) != plan.group);
    let mut dated: Vec<((i64, i64), &Record)> = Vec::new();
    let mut undated = 0;
    for r in rows {
        match span_days(t, r, date, plan.to) {
            Some(days) => dated.push((days, r)),
            None => undated += 1,
        }
    }
    let Some(lo) = dated.iter().map(|((a, _), _)| *a).min() else {
        return undated;
    };
    let hi = dated.iter().map(|((_, b), _)| *b).max().unwrap_or(lo);
    let total = (hi - lo + 1).max(1);
    let pct = |d: i64| -> f64 { (d - lo) as f64 * 100.0 / total as f64 };
    let _ = write!(out, "<div class=\"self-gantt\" data-from=\"{}\" data-days=\"{total}\">", iso(lo));
    // The axis: a mark at the first of every month in range (every third month past two years).
    out.push_str("<div class=\"self-gantt-axis\" aria-hidden=\"true\"><span class=\"self-gantt-label\"></span><span class=\"self-gantt-track\">");
    let (mut y, mut m, _) = civil_from_days(lo);
    // The range's first month is named at its start, unless the next month begins close by.
    let next = if m == 12 { days_from_civil(y + 1, 1, 1) } else { days_from_civil(y, m + 1, 1) };
    let named = (next - lo) * 100 >= total * 8;
    if named {
        let _ = write!(
            out,
            "<span class=\"self-gantt-tick\" style=\"left:0%\">{} {y}</span>",
            MONTHS.get((m as usize).saturating_sub(1)).map_or("", |n| n.get(..3).unwrap_or(n))
        );
    }
    m += 1;
    if m > 12 {
        m = 1;
        y += 1;
    }
    let mut first_named = named;
    let step = if total > 730 { 3 } else { 1 };
    let mut guard = 0;
    loop {
        let first = days_from_civil(y, m, 1);
        if first > hi || guard > 200 {
            break;
        }
        if first >= lo {
            let name = MONTHS.get((m as usize).saturating_sub(1)).map_or("", |n| n.get(..3).unwrap_or(n));
            let _ = write!(
                out,
                "<span class=\"self-gantt-tick\" style=\"left:{:.3}%\">{name}{}</span>",
                pct(first),
                if m == 1 || !first_named { format!(" {y}") } else { String::new() }
            );
            first_named = true;
        }
        m += step;
        while m > 12 {
            m -= 12;
            y += 1;
        }
        guard += 1;
    }
    out.push_str("</span></div>");
    if let Some(now) = today {
        let d = days_from_civil(now.ymd.0, now.ymd.1, now.ymd.2);
        if (lo..=hi).contains(&d) {
            let _ = write!(
                out,
                "<span class=\"self-gantt-today\" style=\"--at:{:.3}%\" title=\"Today\"></span>",
                pct(d)
            );
        }
    }
    let row = |out: &mut String, (a, b): (i64, i64), r: &Record| {
        let label = title.map_or("", |c| t.cell(r, c));
        out.push_str("<div class=\"self-gantt-row\"><span class=\"self-gantt-label\">");
        esc(out, label);
        out.push_str("</span><span class=\"self-gantt-track\">");
        if a == b && plan.to.map_or(true, |c| DateVal::parse(t.cell(r, c)).is_none()) {
            let _ = write!(
                out,
                "<span class=\"self-gantt-milestone\" style=\"left:{:.3}%\" title=\"",
                pct(a) + 50.0 / total as f64
            );
        } else {
            let _ = write!(
                out,
                "<span class=\"self-gantt-bar\" style=\"left:{:.3}%;width:{:.3}%\" title=\"",
                pct(a),
                (b - a + 1) as f64 * 100.0 / total as f64
            );
        }
        push_escaped_attr(out, label);
        let _ = write!(out, ": {}", iso(a));
        if b != a {
            let _ = write!(out, " to {}", iso(b));
        }
        out.push_str("\"></span></span></div>");
    };
    match plan.group {
        Some(g) => {
            let recs: Vec<&Record> = dated.iter().map(|(_, r)| *r).collect();
            for (label, list) in groups(t, &recs, g, false) {
                out.push_str("<div class=\"self-gantt-group\">");
                esc(out, if label.is_empty() { "(none)" } else { &label });
                out.push_str("</div>");
                for r in list {
                    if let Some((days, _)) = dated.iter().find(|(_, x)| std::ptr::eq(*x, r)) {
                        row(out, *days, r);
                    }
                }
            }
        }
        None => {
            for (days, r) in &dated {
                row(out, *days, r);
            }
        }
    }
    out.push_str("</div>");
    undated
}

pub(super) fn iso(days: i64) -> String {
    let (y, m, d) = civil_from_days(days);
    format!("{y:04}-{m:02}-{d:02}")
}

fn form(
    out: &mut String,
    t: &Table,
    shown: &[usize],
    layout: Option<&[FormLine]>,
    related: &[super::spec::FormRecords],
) {
    out.push_str("<div class=\"self-form\">");
    match layout {
        None => {
            for &c in shown {
                field(out, t, c);
            }
        }
        // Lines of fields side by side, under their group's heading (D170).
        Some(lines) => {
            let mut open: Option<&str> = None;
            for line in lines.iter().filter(|l| !l.cols.is_empty() || l.records.is_some()) {
                let group = line.group.as_deref();
                if group != open {
                    if open.is_some() {
                        out.push_str("</fieldset>");
                    }
                    if let Some(g) = group {
                        out.push_str("<fieldset class=\"self-group\"><legend>");
                        esc(out, g);
                        out.push_str("</legend>");
                    }
                    open = group;
                }
                // Lines of another table's records (D172): on a page, an empty table with
                // that table's columns, for a form filled in by hand.
                if let Some((name, _)) = &line.records {
                    if let Some(r) = related.iter().find(|r| &r.name == name) {
                        let cols: Vec<&str> = r
                            .table
                            .columns
                            .iter()
                            .enumerate()
                            .filter(|(i, c)| {
                                *i != r.via && !c.rules.hidden && !c.name.eq_ignore_ascii_case("group")
                            })
                            .map(|(_, c)| c.name.as_str())
                            .collect();
                        out.push_str("<table class=\"self-lines\"><thead><tr>");
                        for c in &cols {
                            out.push_str("<th>");
                            esc(out, c);
                            out.push_str("</th>");
                        }
                        out.push_str("</tr></thead><tbody>");
                        for _ in 0..3 {
                            out.push_str("<tr>");
                            for _ in &cols {
                                out.push_str("<td></td>");
                            }
                            out.push_str("</tr>");
                        }
                        out.push_str("</tbody></table>");
                    }
                    continue;
                }
                out.push_str("<div class=\"self-row\">");
                for &c in &line.cols {
                    field(out, t, c);
                }
                out.push_str("</div>");
            }
            if open.is_some() {
                out.push_str("</fieldset>");
            }
        }
    }
    out.push_str("</div>");
}

/// One field of a static form: its name, a control that takes no typing, and its help.
fn field(out: &mut String, t: &Table, c: usize) {
    let rules = t.columns.get(c).map(|col| &col.rules);
    out.push_str("<label class=\"self-field\"><span>");
    esc(out, name_of(t, c));
    out.push_str("</span>");
    match ty_of(t, c) {
        ColType::Choice(values) => {
            out.push_str("<select disabled><option></option>");
            for v in values {
                out.push_str("<option>");
                esc(out, v);
                out.push_str("</option>");
            }
            out.push_str("</select>");
        }
        // A printed form has a line to sign on (D258).
        ColType::Signature => super::sign::blank(out),
        ty => {
            let kind = match ty {
                ColType::Number => "number",
                ColType::Date => "date",
                ColType::Bool | ColType::Toggle => "checkbox",
                ColType::Rating(_) => "number",
                ColType::Url => "url",
                _ => "text",
            };
            let _ = write!(out, "<input type=\"{kind}\"");
            if let Some(p) = rules.and_then(|r| r.placeholder.as_deref()) {
                out.push_str(" placeholder=\"");
                push_escaped_attr(out, p);
                out.push('"');
            }
            out.push_str(" disabled>");
        }
    }
    if let Some(h) = rules.and_then(|r| r.help.as_deref()) {
        out.push_str("<small>");
        esc(out, h);
        out.push_str("</small>");
    }
    out.push_str("</label>");
}

/// Draws the view: the root element, its content, notes, totals and payload (D82). `page` is
/// what the document says about figures and dates (`set currency`, `set dates`, `set lang`).
#[allow(clippy::too_many_arguments)]
pub fn render(
    t: &Table,
    spec: &Spec,
    plan: &Plan,
    src: &Source<'_>,
    wrap: &Wrapper<'_>,
    today: Option<DateVal>,
    off: &[i64],
    page: &PageLook,
) -> String {
    // A `hidden` column (D153) shows only where `columns` names it.
    let shown: Vec<usize> = spec
        .columns
        .clone()
        // A form's layout (D170) names the fields, where `columns` does not.
        .or_else(|| {
            spec.layout.as_ref().map(|l| l.iter().flat_map(|line| line.cols.iter().copied()).collect())
        })
        .unwrap_or_else(|| {
            (0..t.columns.len()).filter(|&c| !t.columns.get(c).is_some_and(|col| col.rules.hidden)).collect()
        });
    let all = if plan.kind == Kind::Form { Vec::new() } else { rows(t, spec, &shown, today, off) };
    let limit = spec.page.unwrap_or(MAX_STATIC_ROWS).min(MAX_STATIC_ROWS);
    let visible: &[&Record] = all.get(..all.len().min(limit)).unwrap_or(&[]);
    let mut out = String::new();
    let kind_class = format!("self-view-{}", plan.kind.name());
    let classes =
        ["self-view", kind_class.as_str()].into_iter().chain(wrap.classes.iter().map(String::as_str));
    push_open_tag(&mut out, "div", classes, wrap.attrs, &[("data-self-plugin", "view")], false);
    if let Some(title) = &spec.title {
        out.push_str("<p class=\"self-view-title\">");
        esc(&mut out, title);
        out.push_str("</p>");
    }
    let fig = Figures::new(t, page);
    let rules = looks::read(&spec.when, t);
    let draw = Draw { t, fig: &fig, rules: &rules, today, off };
    let mut notes: Vec<String> = Vec::new();
    // The totals written as words under the view: those of columns a table does not show, and
    // all of them under cards, a list, a board, a calendar, a timeline and a chart that is not
    // plain (the client's foot). Tiles are the totals themselves.
    let mut outside = Vec::new();
    match plan.kind {
        // A heat grid, a map and a diagram are drawn by the app; a static page prints their
        // records as a table, with the totals under it (D186).
        Kind::Table | Kind::Hidden | Kind::Heat | Kind::Map | Kind::Flow => {
            out.push_str("<table class=\"self-table\"><thead><tr>");
            for &c in &shown {
                let _ = write!(out, "<th{}>", num_attr(t, c));
                esc(&mut out, name_of(t, c));
                out.push_str("</th>");
            }
            out.push_str("</tr></thead>");
            match plan.group {
                Some(g) if !visible.is_empty() => {
                    for (label, list) in groups(t, visible, g, false) {
                        let _ =
                            write!(out, "<tbody><tr class=\"self-group\"><th colspan=\"{}\">", shown.len());
                        esc(&mut out, &draw.group_label(g, &label));
                        out.push_str(" <span class=\"self-count\">");
                        esc(&mut out, &group_meta(t, spec, &list, &fig));
                        out.push_str("</span></th></tr>");
                        for r in list {
                            draw.table_row(&mut out, r, &shown);
                        }
                        out.push_str("</tbody>");
                    }
                }
                _ if !visible.is_empty() => {
                    out.push_str("<tbody>");
                    for r in visible {
                        draw.table_row(&mut out, r, &shown);
                    }
                    out.push_str("</tbody>");
                }
                _ => {}
            }
            if !spec.totals.is_empty() {
                totals_row(&mut out, t, spec, &all, &fig, &shown);
                outside = totals_line(t, spec, &all, &fig, |x| x.is_some_and(|c| !shown.contains(&c)));
            }
            out.push_str("</table>");
        }
        // Tiles (D186): each total as a large figure, as the client draws them.
        Kind::Stats => tiles(&mut out, t, spec, &fig, &shown, &all, today),
        Kind::Cards | Kind::List => {
            let (open, close) = if plan.kind == Kind::Cards {
                ("<div class=\"self-cards\">", "</div>")
            } else {
                ("<ul class=\"self-list\">", "</ul>")
            };
            let item = |out: &mut String, r: &Record| {
                if plan.kind == Kind::Cards {
                    draw.card(out, r, &shown, None);
                } else {
                    draw.list_item(out, r, &shown);
                }
            };
            match plan.group {
                Some(g) => {
                    for (label, list) in groups(t, visible, g, false) {
                        out.push_str("<div class=\"self-group\">");
                        group_title(&mut out, &draw.group_label(g, &label), list.len());
                        out.push_str(open);
                        for r in list {
                            item(&mut out, r);
                        }
                        out.push_str(close);
                        out.push_str("</div>");
                    }
                }
                None if !visible.is_empty() => {
                    out.push_str(open);
                    for r in visible {
                        item(&mut out, r);
                    }
                    out.push_str(close);
                }
                None => {}
            }
        }
        Kind::Board => {
            let by = plan.by.unwrap_or(0);
            out.push_str("<div class=\"self-board\">");
            for (label, list) in groups(t, visible, by, true) {
                out.push_str("<section class=\"self-board-col\" data-value=\"");
                push_escaped_attr(&mut out, &label);
                out.push_str("\">");
                group_title(&mut out, &draw.group_label(by, &label), list.len());
                for r in list {
                    draw.card(&mut out, r, &shown, Some(by));
                }
                out.push_str("</section>");
            }
            out.push_str("</div>");
        }
        Kind::Calendar => {
            let undated = calendar(&mut out, t, visible, plan.by.unwrap_or(0), plan.to, &shown);
            if undated > 0 {
                notes.push(format!("{} without a date", records(undated)));
            }
        }
        Kind::Gantt => {
            let undated = gantt(&mut out, t, visible, plan, &shown, today);
            if undated > 0 {
                notes.push(format!("{} without a date", records(undated)));
            }
        }
        Kind::Form => form(&mut out, t, &shown, spec.layout.as_deref(), &spec.related),
        // A chart counts every record the view keeps, not a page of them (D134).
        Kind::Chart => {
            let data = super::chart::build(t, spec, plan, &all);
            if !all.is_empty() {
                let ty = spec.chart.unwrap_or_default();
                let look = super::chart::look(t, spec, plan, &fig, ty, &data);
                super::chart::draw(&mut out, &data, ty, name_of(t, plan.by.unwrap_or(0)), &look);
            }
            if data.undated > 0 {
                notes.push(format!("{} without a date", records(data.undated)));
            }
        }
    }
    if plan.kind != Kind::Form && plan.kind != Kind::Stats {
        if all.is_empty() {
            notes.insert(0, "No records".into());
        } else if visible.len() < all.len() && plan.kind != Kind::Chart {
            notes.insert(0, format!("Showing {} of {}", visible.len(), records(all.len())));
        }
    }
    for n in notes {
        note(&mut out, &n);
    }
    let table_like = matches!(plan.kind, Kind::Table | Kind::Hidden | Kind::Heat | Kind::Map | Kind::Flow);
    let quiet =
        plan.kind == Kind::Form || plan.kind == Kind::Stats || (plan.kind == Kind::Chart && spec.plain);
    if !table_like && !quiet {
        outside = totals_line(t, spec, &all, &fig, |_| true);
    }
    if !outside.is_empty() {
        out.push_str("<p class=\"self-view-totals\">");
        esc(&mut out, &outside.join(" · "));
        out.push_str("</p>");
    }
    out.push_str("<script type=\"application/json\" class=\"self-view-data\">");
    payload(&mut out, t, spec, plan, src, &shown, off);
    out.push_str("</script></div>");
    out
}

/// Writes a JSON string (D82 escaping).
fn js(out: &mut String, s: &str) {
    out.push('"');
    for c in s.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            '<' => out.push_str("\\u003c"),
            '>' => out.push_str("\\u003e"),
            '&' => out.push_str("\\u0026"),
            c if (c as u32) < 0x20 => {
                let _ = write!(out, "\\u{:04x}", c as u32);
            }
            c => out.push(c),
        }
    }
    out.push('"');
}

fn js_opt(out: &mut String, s: Option<&str>) {
    match s {
        Some(s) => js(out, s),
        None => out.push_str("null"),
    }
}

fn js_col(out: &mut String, t: &Table, c: Option<usize>) {
    js_opt(out, c.map(|c| name_of(t, c)));
}

fn expr_json(out: &mut String, t: &Table, e: &Expr) {
    match e {
        Expr::Test { col, op, values } => {
            out.push_str("{\"col\":");
            js(out, name_of(t, *col));
            if let Some(op) = op {
                out.push_str(",\"op\":");
                js(out, op.name());
                out.push_str(",\"values\":[");
                for (i, v) in values.iter().enumerate() {
                    if i > 0 {
                        out.push(',');
                    }
                    js(out, v);
                }
                out.push(']');
            }
            out.push('}');
        }
        Expr::And(all) | Expr::Or(all) => {
            out.push_str(if matches!(e, Expr::And(_)) { "{\"and\":[" } else { "{\"or\":[" });
            for (i, x) in all.iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                expr_json(out, t, x);
            }
            out.push_str("]}");
        }
        Expr::Not(x) => {
            out.push_str("{\"not\":");
            expr_json(out, t, x);
            out.push('}');
        }
    }
}

fn payload(
    out: &mut String,
    t: &Table,
    spec: &Spec,
    plan: &Plan,
    src: &Source<'_>,
    shown: &[usize],
    off: &[i64],
) {
    out.push_str("{\"source\":{\"name\":");
    js_opt(out, src.name);
    out.push_str(",\"file\":");
    js_opt(out, src.file);
    // Only on a query, so earlier payloads are unchanged.
    if let Some(q) = src.query {
        out.push_str(",\"query\":");
        js(out, q);
    }
    out.push_str(",\"format\":");
    js(out, src.format.name());
    let _ = write!(
        out,
        ",\"body\":[{},{}],\"view\":[{},{}]}},\"columns\":[",
        src.body.start, src.body.end, src.view.start, src.view.end
    );
    for (i, c) in t.columns.iter().enumerate() {
        if i > 0 {
            out.push(',');
        }
        out.push_str("{\"name\":");
        js(out, &c.name);
        out.push_str(",\"type\":");
        js(out, c.ty.name());
        if let ColType::Rating(max) = &c.ty {
            let _ = write!(out, ",\"max\":{max}");
        }
        if let ColType::Choice(values) | ColType::Suggest(values) = &c.ty {
            out.push_str(",\"choices\":[");
            for (k, v) in values.iter().enumerate() {
                if k > 0 {
                    out.push(',');
                }
                js(out, v);
            }
            out.push(']');
        }
        // A calculated column (D120): read-only, and the client computes it again after an edit.
        if let Some(calc) = &c.calc {
            out.push_str(",\"calc\":");
            js(out, &calc.text);
        }
        // Where the records a looked-up value names are written (D157): a view can go there.
        if let Some(l) = &c.links {
            out.push_str(",\"link\":{\"source\":");
            js(out, &l.source);
            out.push_str(",\"file\":");
            js_opt(out, l.file.as_deref());
            out.push_str(",\"at\":[");
            for (k, (v, at)) in l.at.iter().enumerate() {
                if k > 0 {
                    out.push(',');
                }
                out.push('[');
                js(out, v);
                let _ = write!(out, ",{at}]");
            }
            out.push(']');
            // The records themselves, where there is no text to go to (D162).
            if let Some(p) = &l.peek {
                out.push_str(",\"peek\":{\"columns\":[");
                for (k, name) in p.columns.iter().enumerate() {
                    if k > 0 {
                        out.push(',');
                    }
                    js(out, name);
                }
                out.push_str("],\"records\":[");
                for (k, cells) in p.records.iter().enumerate() {
                    if k > 0 {
                        out.push(',');
                    }
                    out.push('[');
                    for (j, cell) in cells.iter().enumerate() {
                        if j > 0 {
                            out.push(',');
                        }
                        js(out, cell);
                    }
                    out.push(']');
                }
                out.push_str("]}");
            }
            out.push('}');
        }
        // Rules (D153), only when written, so earlier payloads are unchanged.
        let r = &c.rules;
        for (on, word) in [
            (r.required, "required"),
            (r.unique, "unique"),
            (r.readonly, "readonly"),
            (r.hidden, "hidden"),
            (r.warn, "warn"),
        ] {
            if on {
                let _ = write!(out, ",\"{word}\":true");
            }
        }
        if let Some(d) = &r.default {
            out.push_str(",\"default\":");
            js(out, d);
        }
        for (v, word) in [(&r.help, "help"), (&r.placeholder, "placeholder")] {
            if let Some(v) = v {
                let _ = write!(out, ",\"{word}\":");
                js(out, v);
            }
        }
        // The least, the most and the shape a cell may have (D179).
        for (v, word) in [(&r.min, "atLeast"), (&r.max, "atMost"), (&r.pattern, "pattern")] {
            if let Some(v) = v {
                let _ = write!(out, ",\"{word}\":");
                js(out, v);
            }
        }
        // The people who change the column's cells (D178).
        if !r.editors.is_empty() {
            out.push_str(",\"editors\":[");
            for (k, n) in r.editors.iter().enumerate() {
                if k > 0 {
                    out.push(',');
                }
                js(out, n);
            }
            out.push(']');
        }
        // A record another table gets when a change makes a test true (D176).
        if let Some(((text, target), test)) =
            r.starts.as_ref().and_then(|s| super::table::when_test(t, &s.0).ok().map(|e| (s, e)))
        {
            out.push_str(",\"on\":{\"text\":");
            js(out, text);
            out.push_str(",\"test\":");
            expr_json(out, t, &test);
            out.push_str(",\"add\":");
            js(out, target);
            out.push('}');
        }
        // What an empty cell of the column holds (D175).
        if let Some(f) = &r.follows {
            out.push_str(",\"follows\":");
            js(out, f);
        }
        // A field a form shows only while a test holds (D174).
        if let Some((text, test)) =
            r.only.as_deref().and_then(|text| super::table::when_test(t, text).ok().map(|e| (text, e)))
        {
            out.push_str(",\"if\":{\"text\":");
            js(out, text);
            out.push_str(",\"test\":");
            expr_json(out, t, &test);
            out.push('}');
        }
        if let Some((w, test)) =
            r.when.as_ref().and_then(|w| super::table::when_test(t, &w.test).ok().map(|e| (w, e)))
        {
            out.push_str(",\"when\":{\"text\":");
            js(out, &w.test);
            out.push_str(",\"test\":");
            expr_json(out, t, &test);
            out.push_str(",\"then\":");
            js(out, &w.then);
            if let Some(e) = &w.otherwise {
                out.push_str(",\"else\":");
                js(out, e);
            }
            out.push('}');
        }
        out.push('}');
    }
    out.push_str("],\"records\":[");
    for (i, r) in t.records.iter().enumerate() {
        if i > 0 {
            out.push(',');
        }
        let _ = write!(out, "[{},{}", r.span.start, r.span.end);
        for c in &r.cells {
            out.push(',');
            js(out, &c.text);
        }
        out.push(']');
    }
    out.push(']');
    // The cells that hold what their column follows (D175), as `[record, column]`: only when
    // there are some, so earlier payloads are unchanged.
    let followed: Vec<(usize, usize)> = t
        .records
        .iter()
        .enumerate()
        .flat_map(|(i, r)| r.cells.iter().enumerate().filter(|(_, c)| c.followed).map(move |(j, _)| (i, j)))
        .collect();
    if !followed.is_empty() {
        out.push_str(",\"followed\":[");
        for (k, (i, j)) in followed.iter().enumerate() {
            if k > 0 {
                out.push(',');
            }
            let _ = write!(out, "[{i},{j}]");
        }
        out.push(']');
    }
    // Dates written as links to other dates (D225), as `[record, column, "as written"]`.
    let mut first = true;
    for (i, r) in t.records.iter().enumerate() {
        for (j, c) in r.cells.iter().enumerate() {
            let Some(raw) = &c.linked else { continue };
            out.push_str(if first { ",\"linked\":[" } else { "," });
            first = false;
            let _ = write!(out, "[{i},{j},");
            js(out, raw);
            out.push(']');
        }
    }
    if !first {
        out.push(']');
    }
    out.push_str(",\"view\":{\"kind\":");
    js(out, plan.kind.name());
    out.push_str(",\"by\":");
    js_col(
        out,
        t,
        if matches!(
            plan.kind,
            Kind::Board | Kind::Calendar | Kind::Gantt | Kind::Chart | Kind::Heat | Kind::Map | Kind::Flow
        ) {
            plan.by
        } else {
            None
        },
    );
    // A chart's type and a date column's period (D134), only when set, so earlier payloads
    // are unchanged.
    if plan.kind == Kind::Chart {
        out.push_str(",\"chart\":");
        js(out, spec.chart.unwrap_or_default().name());
    }
    if let Some(p) = spec.period {
        out.push_str(",\"period\":");
        js(out, p.name());
    }
    if plan.to.is_some() {
        out.push_str(",\"to\":");
        js_col(out, t, plan.to);
    }
    out.push_str(",\"group\":");
    // A board's `group` is its lanes (D249); a calendar has none.
    js_col(out, t, if plan.kind == Kind::Calendar { None } else { plan.group });
    out.push_str(",\"sort\":[");
    for (i, (c, desc)) in spec.sort.iter().enumerate() {
        if i > 0 {
            out.push(',');
        }
        out.push('[');
        js(out, name_of(t, *c));
        out.push_str(if *desc { ",\"desc\"]" } else { ",\"asc\"]" });
    }
    out.push_str("],\"filter\":[");
    if let Some(f) = &spec.filter {
        for (i, (text, e)) in f.terms.iter().enumerate() {
            if i > 0 {
                out.push(',');
            }
            out.push_str("{\"text\":");
            js(out, text);
            out.push_str(",\"test\":");
            expr_json(out, t, e);
            out.push('}');
        }
    }
    out.push_str("],\"columns\":[");
    for (i, c) in shown.iter().enumerate() {
        if i > 0 {
            out.push(',');
        }
        js(out, name_of(t, *c));
    }
    out.push_str("],\"page\":");
    match spec.page {
        Some(n) => {
            let _ = write!(out, "{n}");
        }
        None => out.push_str("null"),
    }
    out.push_str(",\"search\":");
    js_opt(out, spec.search.as_deref());
    out.push_str(",\"totals\":[");
    for (i, (agg, c)) in spec.totals.iter().enumerate() {
        if i > 0 {
            out.push(',');
        }
        out.push('[');
        js(out, agg.name());
        out.push(',');
        js_col(out, t, *c);
        out.push(']');
    }
    out.push_str("],\"title\":");
    js_opt(out, spec.title.as_deref());
    // Only when set, so earlier payloads are unchanged.
    if spec.plain {
        out.push_str(",\"plain\":true");
    }
    if spec.find {
        out.push_str(",\"find\":true");
    }
    // Who may change what (D154).
    if spec.readonly {
        out.push_str(",\"readonly\":true");
    }
    if let Some(locked) = spec.locked {
        let _ = write!(out, ",\"locked\":{locked}");
    }
    if let Some(views) = &spec.views {
        out.push_str(",\"views\":[");
        for (i, k) in views.iter().enumerate() {
            if i > 0 {
                out.push(',');
            }
            js(out, k.name());
        }
        out.push(']');
    }
    // The people who change records here (D178).
    if let Some(names) = &spec.editors {
        out.push_str(",\"editors\":[");
        for (i, n) in names.iter().enumerate() {
            if i > 0 {
                out.push(',');
            }
            js(out, n);
        }
        out.push(']');
    }
    if let Some(flow) = spec.flow {
        out.push_str(",\"flow\":");
        js(out, flow);
    }
    // A board's limits and the column that colours its cards (D249), only when written.
    if !spec.limits.is_empty() {
        out.push_str(",\"limits\":[");
        for (i, (value, n)) in spec.limits.iter().enumerate() {
            if i > 0 {
                out.push(',');
            }
            out.push('[');
            js_opt(out, value.as_deref());
            out.push(',');
            out.push_str(&n.to_string());
            out.push(']');
        }
        out.push(']');
    }
    if spec.tone.is_some() {
        out.push_str(",\"tone\":");
        js_col(out, t, spec.tone);
    }
    // A flow's link column or table of links, and its direction (D250).
    if let Some(link) = &spec.link {
        out.push_str(",\"link\":");
        js(out, link);
    }
    if let Some(way) = spec.direction {
        out.push_str(",\"direction\":");
        js(out, way);
    }
    // Rules that colour and mark records (D259), as written.
    if !spec.when.is_empty() {
        out.push_str(",\"when\":[");
        for (i, w) in spec.when.iter().enumerate() {
            if i > 0 {
                out.push(',');
            }
            js(out, w);
        }
        out.push(']');
    }
    // Buttons that run an action for a record (D267), only when written: `[label, action]`.
    if !spec.buttons.is_empty() {
        out.push_str(",\"buttons\":[");
        for (i, (label, action)) in spec.buttons.iter().enumerate() {
            if i > 0 {
                out.push(',');
            }
            out.push('[');
            js(out, label);
            out.push(',');
            js(out, action);
            out.push(']');
        }
        out.push(']');
    }
    // How a form shows the record a picked value names (D213).
    if let Some(linked) = spec.linked {
        out.push_str(",\"linked\":");
        js(out, linked);
    }
    // A form's lines (D170).
    if let Some(layout) = &spec.layout {
        out.push_str(",\"layout\":[");
        for (i, line) in layout.iter().enumerate() {
            if i > 0 {
                out.push(',');
            }
            out.push_str("{\"group\":");
            js_opt(out, line.group.as_deref());
            out.push_str(",\"fields\":[");
            for (j, c) in line.cols.iter().enumerate() {
                if j > 0 {
                    out.push(',');
                }
                js(out, name_of(t, *c));
            }
            out.push(']');
            if let Some((name, _)) = &line.records {
                out.push_str(",\"records\":");
                js(out, name);
            }
            // The test the line's group is shown on (D210).
            if let Some((text, test)) =
                line.only.as_deref().and_then(|text| super::table::when_test(t, text).ok().map(|e| (text, e)))
            {
                out.push_str(",\"if\":{\"text\":");
                js(out, text);
                out.push_str(",\"test\":");
                expr_json(out, t, &test);
                out.push('}');
            }
            out.push('}');
        }
        out.push(']');
    }
    out.push('}');
    // The tables a form shows as lines (D172): each with a payload of its own, so the form
    // edits them as a view of that table would.
    // And the tables a change of this one starts a record in (D176), without their records.
    for (word, list) in [("related", &spec.related), ("starts", &spec.starts)] {
        if list.is_empty() {
            continue;
        }
        let _ = write!(out, ",\"{word}\":[");
        for (i, r) in list.iter().enumerate() {
            if i > 0 {
                out.push(',');
            }
            out.push_str("{\"name\":");
            js(out, &r.name);
            out.push_str(",\"via\":");
            js(out, name_of(&r.table, r.via));
            out.push_str(",\"key\":");
            js(out, name_of(t, r.key));
            out.push_str(",\"payload\":");
            // A title no view line would write keeps this payload's state apart from a view's.
            let lines = Spec {
                title: Some(format!("{} ({})", r.name, if word == "related" { "lines" } else { "started" })),
                readonly: r.readonly,
                locked: Some(true),
                ..Spec::default()
            };
            let as_table = Plan { kind: Kind::Table, by: None, to: None, group: None };
            let source = Source {
                query: None,
                name: Some(&r.name),
                file: r.file.as_deref(),
                format: r.format,
                body: r.body,
                view: selfscribe_core::Span::empty(0),
            };
            let all: Vec<usize> = (0..r.table.columns.len()).collect();
            payload(out, &r.table, &lines, &as_table, &source, &all, off);
            out.push('}');
        }
        out.push(']');
    }
    // The document's days off (D119), only when it has some, so earlier payloads are unchanged.
    if !off.is_empty() {
        out.push_str(",\"holidays\":[");
        for (i, d) in off.iter().enumerate() {
            if i > 0 {
                out.push(',');
            }
            let (y, m, dd) = civil_from_days(*d);
            let _ = write!(out, "\"{y:04}-{m:02}-{dd:02}\"");
        }
        out.push(']');
    }
    out.push('}');
}

#[cfg(test)]
mod url_text_tests {
    #[test]
    fn url_text_drops_mailto_and_tel() {
        assert_eq!(super::url_text("mailto:ana@example.com"), "ana@example.com");
        assert_eq!(super::url_text("TEL:+44 20"), "+44 20");
        assert_eq!(super::url_text("https://example.com"), "https://example.com");
    }
}
