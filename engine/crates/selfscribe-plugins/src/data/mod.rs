//! `data` and `view`: typed records in plain text and the views that show them (D80-D82).
//!
//! A data block names a source (its body, or a project file read through the resolver) and
//! draws a view of itself; a `view:` line draws another view of a source found by name among
//! the file's data blocks, or of a file path. Output is one `Raw` node per view: static HTML
//! plus a JSON payload of every record for the client half.

#![allow(clippy::option_option, clippy::single_match_else)]

pub mod calc;
pub mod chart;
pub mod chartdraw;
pub mod dates;
pub mod figures;
pub mod filter;
pub mod json;
pub mod looks;
pub mod render;
pub mod schedule;
pub mod sign;
pub mod spec;
pub mod table;
pub mod types;

#[cfg(test)]
mod tests;

use render::{Plan, Source, Wrapper};
use selfscribe_core::ast::MadeBy;
use selfscribe_core::diag::Severity;
use selfscribe_core::plugin::{Peer, Plugin, PluginCtx, PluginOutput};
use selfscribe_core::render::html::push_escaped_text;
use selfscribe_core::{Node, Span};
use spec::{is_option, tokenize, Kind, Spec, Tok, Token};
use std::hash::{Hash, Hasher};
use std::rc::Rc;
use table::{Format, Found, Line, Table};
use types::{ColType, DateVal};

/// The `data` target (D80).
pub struct Data;
/// The `view` target (D80).
pub struct View;

/// A diagnostic waiting to be emitted in order.
#[derive(Clone)]
struct Diag {
    severity: Severity,
    at: usize,
    message: String,
}

impl Diag {
    fn warn(at: usize, message: impl Into<String>) -> Self {
        Diag { severity: Severity::Warning, at, message: message.into() }
    }
}

/// What a data block's info says (D80).
struct Info {
    tokens: Vec<Token>,
    /// Where the info text starts in the source (when found on the opening line).
    base: usize,
    name: Option<(String, usize)>,
    format: Option<Format>,
    from: Option<(String, usize)>,
    /// `from NAME where TEST` (D155): the tokens of the test.
    filter: Option<(usize, usize)>,
    /// `per COLUMN …` (D156): the query totals instead of listing.
    per: Option<Per>,
    /// The info as written (the tokens' offsets are into it).
    text: String,
    /// The index of the first view option token.
    rest: usize,
}

fn parse_info(info: &str, base: usize) -> Info {
    let tokens = tokenize(info);
    let mut i = 0;
    let mut name = None;
    if let Some(t) = tokens.first().filter(|t| t.text().is_some() && !is_option(t)) {
        name = Some((t.text().unwrap_or("").to_string(), t.start));
        i = 1;
    }
    let mut format = None;
    if let Some(f) = tokens.get(i).and_then(Token::word).and_then(Format::from_word) {
        format = Some(f);
        i += 1;
    }
    let mut from = None;
    if tokens.get(i).and_then(Token::word) == Some("from") {
        i += 1;
        let path = tokens
            .get(i)
            .filter(|t| t.text().is_some())
            .map(|t| (t.text().unwrap_or("").to_string(), t.start));
        if path.is_some() {
            i += 1;
        }
        from = Some(path.unwrap_or_default());
    }
    // A reserved connector takes the rest of the line.
    if from.as_ref().is_some_and(|(p, _)| p == "sqlite") {
        i = tokens.len();
    }
    // `from NAME where TEST` (D155): the records of another source that pass a test. The
    // test runs to the first view option outside parentheses.
    let mut filter = None;
    if from.is_some() && tokens.get(i).and_then(Token::word) == Some("where") {
        let start = i + 1;
        let mut depth = 0i32;
        i = start;
        while let Some(t) = tokens.get(i) {
            match t.tok {
                Tok::LParen => depth += 1,
                Tok::RParen => depth -= 1,
                _ => {}
            }
            if depth <= 0 && (is_option(t) || t.word() == Some("per")) {
                break;
            }
            i += 1;
        }
        filter = Some((start, i));
    }
    // `per COLUMN sum A, B avg C count` (D156): one record for each value of COLUMN.
    let mut per = None;
    if from.is_some() && tokens.get(i).and_then(Token::word) == Some("per") {
        let at = i;
        i += 1;
        let column = tokens.get(i).filter(|t| t.text().is_some() && !is_option(t)).map(|_| i);
        i += usize::from(column.is_some());
        // `across COLUMN` (D165): a column of the result for each value of it (a pivot).
        let mut across = None;
        if tokens.get(i).and_then(Token::word) == Some("across") {
            let word = i;
            i += 1;
            let col = tokens.get(i).filter(|t| t.text().is_some() && !is_option(t)).map(|_| i);
            i += usize::from(col.is_some());
            across = Some((word, col));
        }
        let mut totals: Vec<(spec::Agg, usize)> = Vec::new();
        let mut count = false;
        loop {
            if tokens.get(i).is_some_and(|t| t.tok == Tok::Comma) {
                i += 1;
            }
            let agg = match tokens.get(i).and_then(Token::word) {
                Some("count") => {
                    count = true;
                    i += 1;
                    continue;
                }
                Some("sum") => spec::Agg::Sum,
                Some("avg") => spec::Agg::Avg,
                Some("min") => spec::Agg::Min,
                Some("max") => spec::Agg::Max,
                _ => break,
            };
            i += 1;
            while tokens.get(i).is_some_and(|t| t.text().is_some() && !is_option(t)) {
                totals.push((agg, i));
                i += 1;
                let more = tokens.get(i).is_some_and(|t| t.tok == Tok::Comma)
                    && tokens.get(i + 1).is_some_and(|t| t.text().is_some() && !is_option(t));
                if !more {
                    break;
                }
                i += 1;
            }
        }
        per = Some(Per { at, column, across, totals, count });
    }
    Info { tokens, base, name, format, from, filter, per, text: info.to_string(), rest: i }
}

/// `per COLUMN …` on a query (D156): token indices of the column and of each total's column.
struct Per {
    at: usize,
    column: Option<usize>,
    /// `across COLUMN` (D165): the word's token and the column's, when one follows.
    across: Option<(usize, Option<usize>)>,
    totals: Vec<(spec::Agg, usize)>,
    count: bool,
}

/// One record for each value of a column, with totals of the records that hold it (D156).
/// The records are worked out, not written anywhere: views of them are read only. `None`
/// (with the reason in `doc`) when the column is not one of the table's.
fn summarise(t: &Table, info: &Info, per: &Per, at: usize, doc: &mut Vec<Diag>) -> Option<Table> {
    let place = |i: usize| info.base + info.tokens.get(i).map_or(0, |t| t.start);
    let text = |i: usize| info.tokens.get(i).and_then(Token::text).unwrap_or("");
    let Some(ci) = per.column else {
        doc.push(Diag::warn(place(per.at), "'per' needs a column"));
        return None;
    };
    let Some(g) = t.column(text(ci)) else {
        doc.push(Diag::warn(place(ci), format!("unknown column '{}'", text(ci))));
        return None;
    };
    let plain = |ty: ColType, name: String| table::Column {
        name,
        ty,
        declared: true,
        from: None,
        calc: None,
        rules: types::Rules::default(),
        links: None,
    };
    let group = t.columns.get(g)?;
    // The column the totals are per stays what it was (D161): a `choice(from clients.name)`
    // still points at `clients`, so a calculated column of the totals can read through it
    // (`cost = sum_hours * client.rate`) and its values still lead to their records.
    let mut columns = vec![table::Column {
        from: group.from.clone(),
        links: group.links.clone(),
        ..plain(group.ty.clone(), group.name.clone())
    }];
    let mut totals: Vec<(spec::Agg, usize)> = Vec::new();
    for &(agg, ti) in &per.totals {
        let Some(c) = t.column(text(ti)) else {
            doc.push(Diag::warn(place(ti), format!("unknown column '{}'", text(ti))));
            continue;
        };
        let Some(col) = t.columns.get(c) else { continue };
        let number = matches!(col.ty, ColType::Number | ColType::Rating(_));
        let ok = number || (matches!(agg, spec::Agg::Min | spec::Agg::Max) && col.ty == ColType::Date);
        if !ok {
            let what =
                if matches!(agg, spec::Agg::Sum | spec::Agg::Avg) { "number" } else { "number or date" };
            doc.push(Diag::warn(place(ti), format!("'{}' is not a {what} column", col.name)));
            continue;
        }
        // `sum_hours`: a name a view can write without quotes.
        let name = format!("{}_{}", agg.name(), col.name.replace(char::is_whitespace, "_"));
        let ty = if col.ty == ColType::Date { ColType::Date } else { ColType::Number };
        columns.push(plain(ty, name));
        totals.push((agg, c));
    }
    if per.count {
        // Not `count`: that is a view's word, and this column has to be nameable in one.
        columns.push(plain(ColType::Number, "records".to_string()));
    }
    let rows: Vec<&table::Record> = t.records.iter().collect();
    let cell = |text: String| table::Cell { text, at, ..table::Cell::default() };
    // A pivot (D165): `per client across month sum hours` has a column for each month and
    // one for the whole line. One total fills the cells: the first written, else the count.
    if let Some((word, col)) = per.across {
        let found = match col {
            None => {
                doc.push(Diag::warn(place(word), "'across' needs a column"));
                None
            }
            Some(ai) => {
                let c = t.column(text(ai));
                if c.is_none() {
                    doc.push(Diag::warn(place(ai), format!("unknown column '{}'", text(ai))));
                }
                c
            }
        };
        if let Some(a) = found {
            if totals.len() + usize::from(per.count) > 1 {
                doc.push(Diag::warn(
                    place(word),
                    "'across' fills its columns with one total: the first is used",
                ));
            }
            let measure = totals.first().copied();
            let ty = match measure {
                Some((_, c)) if t.columns.get(c).is_some_and(|x| x.ty == ColType::Date) => ColType::Date,
                _ => ColType::Number,
            };
            let value = |list: &[&table::Record]| match measure {
                // Nothing to total is an empty cell, so a view's own totals skip it.
                Some(_) if list.is_empty() => String::new(),
                Some((agg, c)) => render::total(t, list, agg, Some(c)).unwrap_or_default(),
                None => list.len().to_string(),
            };
            let over = render::groups(t, &rows, a, false);
            let mut columns = vec![columns.swap_remove(0)];
            for (label, _) in &over {
                let base = if label.is_empty() { "(none)".to_string() } else { label.clone() };
                // A value that is also a column's name here gets a mark, so both can be named.
                let mut name = base.clone();
                while name == "total" || columns.iter().any(|c| c.name == name) {
                    name.push('_');
                }
                columns.push(plain(ty.clone(), name));
            }
            columns.push(plain(ty, "total".to_string()));
            let records = render::groups(t, &rows, g, false)
                .into_iter()
                .map(|(label, list)| {
                    let mut cells = vec![cell(label)];
                    for (_, with) in &over {
                        let both: Vec<&table::Record> = list
                            .iter()
                            .copied()
                            .filter(|r| with.iter().any(|x| std::ptr::eq(*x, *r)))
                            .collect();
                        cells.push(cell(value(&both)));
                    }
                    cells.push(cell(value(&list)));
                    table::Record { span: Span::empty(at), cells }
                })
                .collect();
            return Some(Table { columns, records, header_found: Vec::new(), found: Vec::new() });
        }
    }
    let records = render::groups(t, &rows, g, false)
        .into_iter()
        .map(|(label, list)| {
            let mut cells = vec![cell(label)];
            for &(agg, c) in &totals {
                cells.push(cell(render::total(t, &list, agg, Some(c)).unwrap_or_default()));
            }
            if per.count {
                cells.push(cell(list.len().to_string()));
            }
            table::Record { span: Span::empty(at), cells }
        })
        .collect();
    Some(Table { columns, records, header_found: Vec::new(), found: Vec::new() })
}

/// What is said of two queries that name each other (D155).
const CIRCLE: &str = "takes its records from this source, which takes them from it";

thread_local! {
    /// How deep sources are being read through each other (D155): two that name each other stop.
    static DEPTH: std::cell::Cell<u8> = const { std::cell::Cell::new(0) };
}

fn name_ok(n: &str) -> bool {
    let mut c = n.chars();
    c.next().is_some_and(|c| c.is_ascii_alphabetic())
        && c.all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
}

/// The line holding byte `at`: `[line start, line end)` without the break.
fn line_around(src: &str, at: usize) -> (usize, usize) {
    let start = src.get(..at).and_then(|s| s.rfind('\n')).map_or(0, |i| i + 1);
    let rest = src.get(at..).unwrap_or("");
    let mut end = at + rest.find('\n').unwrap_or(rest.len());
    if end > at && src.as_bytes().get(end - 1) == Some(&b'\r') {
        end -= 1;
    }
    (start, end)
}

/// A data block as the plugin sees it: from its node or from a peer.
struct Block {
    span: Span,
    content: Option<Span>,
}

impl Block {
    /// The opening line's span from the node start.
    fn opener(&self, src: &str) -> Span {
        let (_, end) = line_around(src, self.span.start);
        Span::new(self.span.start, end.max(self.span.start))
    }
}

/// The records a block holds, where they came from, and what was found.
struct Loaded {
    table: Table,
    format: Format,
    file: Option<String>,
    body: Span,
    /// Problems in the document (info, from-block header), in order.
    doc: Vec<Diag>,
    /// Header and cell problems of the document's text (when the records are in the document).
    doc_found: Vec<Found>,
    /// Problems in the file (key and text), when the records came from a file.
    file_found: Option<(String, String, Vec<Found>)>,
    /// The source the records are really in, for a block that takes another's (D155): edits
    /// made in its views go to that source's lines.
    origin: Option<String>,
    /// The records are totals worked out by a query (D156): no view can change them.
    worked_out: bool,
}

/// Why a source could not be loaded; the diagnostic is in `doc` (D80).
struct Missing {
    doc: Vec<Diag>,
    error: Option<Diag>,
}

fn is_data_path(p: &str) -> bool {
    p.contains('/') || Format::from_path(p).is_some()
}

/// Reads a file source (D80): the path as written, where it is written.
fn load_file(
    ctx: &mut PluginCtx<'_>,
    path: &str,
    at: usize,
) -> Result<(Table, Format, String, String), Diag> {
    let Some(format) = Format::from_path(path) else {
        return Err(Diag::warn(at, format!("unsupported data file '{path}'")));
    };
    let Some(file) = ctx.read_file(path) else {
        return Err(Diag {
            severity: Severity::Error,
            at,
            message: format!("cannot resolve data file '{path}'"),
        });
    };
    let lines = table::lines_of(&file.text, 0, file.text.len(), "");
    let t = table::read(&file.text, &lines, format);
    Ok((t, format, file.key, file.text))
}

/// The distinct values of a lookup's column, in order (D111). `Err` carries the warning.
fn lookup_values(
    ctx: &mut PluginCtx<'_>,
    l: &table::Lookup,
) -> Result<(Vec<String>, Option<table::Links>), String> {
    lookup_records(ctx, l, false)
}

/// A form shows the record a linked value names and works its lookups out as they are typed
/// (D171): the first records of each source its columns pick from go along whole.
fn form_peeks(ctx: &mut PluginCtx<'_>, t: &mut Table) {
    for i in 0..t.columns.len() {
        let Some(col) = t.columns.get(i) else { continue };
        let wanted = col.links.as_ref().is_some_and(|k| k.peek.is_none());
        let Some(l) = col.from.clone().filter(|_| wanted) else { continue };
        if let Ok((_, Some(links))) = lookup_records(ctx, &l, true) {
            if let Some(col) = t.columns.get_mut(i) {
                col.links = Some(links);
            }
        }
    }
}

/// Finds the tables a form's layout names as lines (D172): a source of this document with a
/// `choice(from ME.…)` column. A name that is neither a column nor such a table is a warning.
fn form_records(
    ctx: &mut PluginCtx<'_>,
    spec: &mut Spec,
    t: &Table,
    me: Option<&str>,
    base: usize,
    diags: &mut Vec<Diag>,
) {
    let named: Vec<(String, usize)> =
        spec.layout.iter().flatten().filter_map(|l| l.records.clone()).collect();
    for (name, at) in named {
        let peer = ctx.peers("data").into_iter().find(|p| peer_name(p).as_deref() == Some(name.as_str()));
        let (Some(p), Some(me)) = (peer, me) else {
            diags.push(Diag::warn(base + at, format!("unknown column '{name}'")));
            continue;
        };
        let info = parse_info(p.attr("info").unwrap_or(""), p.span.start);
        let block = Block { span: p.span, content: p.content };
        let Ok(loaded) = load_block(ctx, &block, &info, true) else {
            diags.push(Diag::warn(base + at, format!("unknown source '{name}'")));
            continue;
        };
        let Some(via) =
            loaded.table.columns.iter().position(|c| c.from.as_ref().is_some_and(|l| l.source == me))
        else {
            diags.push(Diag::warn(base + at, format!("no column of '{name}' is a choice(from {me}.…)")));
            continue;
        };
        let key_name =
            loaded.table.columns.get(via).and_then(|c| c.from.as_ref()).and_then(|l| l.column.clone());
        let key = match key_name {
            Some(k) => t.column(&k),
            None => Some(0),
        };
        let Some(key) = key else {
            diags.push(Diag::warn(base + at, format!("'{name}' points at a column '{me}' does not have")));
            continue;
        };
        // The lines are a form too: they carry the records their own columns pick from.
        let mut table = loaded.table.clone();
        form_peeks(ctx, &mut table);
        spec.related.push(spec::FormRecords {
            name: loaded.origin.clone().unwrap_or(name),
            table,
            file: loaded.file.clone(),
            format: loaded.format,
            body: loaded.body,
            via,
            key,
            readonly: loaded.worked_out,
        });
    }
}

/// Finds the tables this one's columns start a record in (`on TEST add TABLE`, D176): a source
/// of this document with a `choice(from ME.…)` column, as a form's lines are. They go along
/// without their records: a view only adds to them.
fn start_targets(
    ctx: &mut PluginCtx<'_>,
    spec: &mut Spec,
    t: &Table,
    me: Option<&str>,
    diags: &mut Vec<Diag>,
) {
    let named: Vec<(String, usize)> = t
        .columns
        .iter()
        .filter_map(|c| c.rules.starts.as_ref().map(|(_, target)| (target.clone(), c.rules.at)))
        .collect();
    for (name, at) in named {
        if spec.starts.iter().any(|s| s.name == name) {
            continue;
        }
        let peer = ctx.peers("data").into_iter().find(|p| peer_name(p).as_deref() == Some(name.as_str()));
        let (Some(p), Some(me)) = (peer, me) else {
            diags.push(Diag::warn(at, format!("on: unknown source '{name}'")));
            continue;
        };
        let info = parse_info(p.attr("info").unwrap_or(""), p.span.start);
        let block = Block { span: p.span, content: p.content };
        let Ok(loaded) = load_block(ctx, &block, &info, false) else {
            diags.push(Diag::warn(at, format!("on: unknown source '{name}'")));
            continue;
        };
        let Some(via) =
            loaded.table.columns.iter().position(|c| c.from.as_ref().is_some_and(|l| l.source == me))
        else {
            diags.push(Diag::warn(at, format!("on: no column of '{name}' is a choice(from {me}.…)")));
            continue;
        };
        let key_name =
            loaded.table.columns.get(via).and_then(|c| c.from.as_ref()).and_then(|l| l.column.clone());
        let Some(key) = (match key_name {
            Some(k) => t.column(&k),
            None => Some(0),
        }) else {
            diags.push(Diag::warn(at, format!("on: '{name}' points at a column '{me}' does not have")));
            continue;
        };
        let mut table = loaded.table.clone();
        table.records.clear();
        spec.starts.push(spec::FormRecords {
            name: loaded.origin.clone().unwrap_or(name),
            table,
            file: loaded.file.clone(),
            format: loaded.format,
            body: loaded.body,
            via,
            key,
            readonly: loaded.worked_out,
        });
    }
}

/// A flow's table of links (`link legs`, D250): a data block of this document whose records
/// join this table's records, `from` one `to` another. It goes along whole, as a form's lines
/// do, so the diagram needs no view of it on the page. A name that is neither a column nor a
/// data block (nor a file, which the client looks for on the page) is a warning.
fn link_records(ctx: &mut PluginCtx<'_>, spec: &mut Spec, t: &Table, base: usize, diags: &mut Vec<Diag>) {
    let Some(name) = spec.link.clone() else { return };
    if t.column(&name).is_some() || spec.related.iter().any(|r| r.name == name) {
        return;
    }
    let peer = ctx.peers("data").into_iter().find(|p| peer_name(p).as_deref() == Some(name.as_str()));
    let loaded = peer.and_then(|p| {
        let info = parse_info(p.attr("info").unwrap_or(""), p.span.start);
        let block = Block { span: p.span, content: p.content };
        load_block(ctx, &block, &info, false).ok()
    });
    let Some(loaded) = loaded else {
        if !name.contains('.') && !name.contains('/') {
            diags.push(Diag::warn(
                base + spec.link_at,
                format!("'link {name}' is neither a column nor a data block"),
            ));
        }
        return;
    };
    // The column that names where a link starts: `from`, `source` or `parent`, else the first.
    let via = loaded
        .table
        .columns
        .iter()
        .position(|c| matches!(c.name.to_lowercase().as_str(), "from" | "source" | "parent"))
        .unwrap_or(0);
    spec.related.push(spec::FormRecords {
        name: loaded.origin.clone().unwrap_or(name),
        table: loaded.table.clone(),
        file: loaded.file.clone(),
        format: loaded.format,
        body: loaded.body,
        via,
        key: 0,
        readonly: loaded.worked_out,
    });
}

/// `lookup_values`; with `all`, the records looked up go along whole whatever they are kept in.
fn lookup_records(
    ctx: &mut PluginCtx<'_>,
    l: &table::Lookup,
    all: bool,
) -> Result<(Vec<String>, Option<table::Links>), String> {
    let (file, block);
    // Where the records looked up are written (D157): a file's key, or this document; none
    // for records a query worked out.
    let place: Option<Option<String>>;
    let t: &Table = if is_data_path(&l.source) {
        let (t, _, key, _) = load_file(ctx, &l.source, l.at).map_err(|d| d.message)?;
        file = t;
        place = Some(Some(key));
        &file
    } else {
        let peer = ctx.peers("data").into_iter().find(|p| peer_name(p).as_deref() == Some(l.source.as_str()));
        let Some(p) = peer else { return Err(format!("unknown source '{}'", l.source)) };
        let info = parse_info(p.attr("info").unwrap_or(""), p.span.start);
        let b = Block { span: p.span, content: p.content };
        block = load_block(ctx, &b, &info, false).map_err(|_| format!("unknown source '{}'", l.source))?;
        place = if block.worked_out { None } else { Some(block.file.clone()) };
        &block.table
    };
    let c = match &l.column {
        Some(name) => t.column(name).ok_or_else(|| format!("unknown column '{name}'"))?,
        None => 0,
    };
    let mut out: Vec<String> = Vec::new();
    let mut at: Vec<(String, usize)> = Vec::new();
    // A table of a database has no text a view could open: its first records go along whole.
    let whole = all || matches!(&place, Some(Some(key)) if table::is_table_key(key));
    let mut records: Vec<Vec<String>> = Vec::new();
    for r in &t.records {
        let v = t.cell(r, c).trim();
        if !v.is_empty() && !out.iter().any(|x| x == v) {
            out.push(v.to_string());
            if at.len() < table::MAX_LINKS {
                at.push((v.to_string(), r.span.start));
                if whole && records.len() < table::MAX_PEEK {
                    records.push((0..t.columns.len()).map(|i| t.cell(r, i).trim().to_string()).collect());
                }
            }
        }
    }
    let peek =
        whole.then(|| table::Peek { columns: t.columns.iter().map(|c| c.name.clone()).collect(), records });
    let links = place.map(|file| table::Links { source: l.source.clone(), file, at, peek });
    Ok((out, links))
}

/// Fills `choice(from …)` and `suggest(from …)` columns with another source's values (D111).
/// Without `follow` (a source read for another's lookup) they become plain suggestions, so
/// lookups never chain. A lookup that fails, or finds no values, is a suggestion column.
/// Returns the warnings, each marked in the document or in the text read.
fn resolve_lookups(ctx: &mut PluginCtx<'_>, t: &mut Table, follow: bool) -> Vec<(bool, Found)> {
    let mut out = Vec::new();
    for i in 0..t.columns.len() {
        let Some(l) = t.columns.get(i).and_then(|c| c.from.clone()) else { continue };
        let values = if follow { lookup_values(ctx, &l) } else { Ok((Vec::new(), None)) };
        let Some(col) = t.columns.get_mut(i) else { continue };
        match values {
            Ok((v, links)) if !v.is_empty() => {
                if let ColType::Choice(x) | ColType::Suggest(x) = &mut col.ty {
                    *x = v;
                }
                col.links = links;
            }
            Ok(_) => col.ty = ColType::Suggest(Vec::new()),
            Err(message) => {
                col.ty = ColType::Suggest(Vec::new());
                out.push((l.doc, Found { error: false, at: l.at, message }));
            }
        }
    }
    out
}

/// Who a table is, for the tables whose rows point at it (D139, D270): its name in the
/// document, and the key of the file its records are kept in. Another table's
/// `choice(from NAME.…)` or `choice(from FILE)` column points at it by either.
#[derive(Clone, Copy)]
struct Me<'a> {
    name: Option<&'a str>,
    file: Option<&'a str>,
}

impl Me<'_> {
    /// How a column that points here is written, for a message.
    fn wanted(&self) -> String {
        match (self.name, self.file) {
            (Some(n), _) => format!("{n}.…"),
            (None, Some(f)) => f.to_string(),
            (None, None) => String::new(),
        }
    }
}

/// Whether the lookup `l` names the table `me`: by its name, or by a path that reads its file.
fn points_here(ctx: &mut PluginCtx<'_>, l: &table::Lookup, me: Me<'_>) -> bool {
    if me.name == Some(l.source.as_str()) {
        return true;
    }
    match me.file {
        Some(key) if is_data_path(&l.source) => ctx.read_file(&l.source).is_some_and(|f| f.key == key),
        _ => false,
    }
}

/// Fills a table's calculated columns (D120). With `follow`, lookups read their sources and
/// working days skip the document's holidays; without it (a source read for another), lookups
/// and holidays are left out, so nothing chains. Returns the header problems, each marked in
/// the document or in the text read.
///
/// Totals over another table's rows (`sum(jobs.total)`, D139) are read only at the top
/// (`Follow::All`); the table they read is calculated with its lookups but without totals of
/// its own, so two tables that total each other never loop. `me` is who this table is, the
/// one the other table's `choice(from …)` column points at.
fn calculate(
    ctx: &mut PluginCtx<'_>,
    t: &mut Table,
    follow: Follow,
    here: Span,
    me: Me<'_>,
) -> Vec<(bool, Found)> {
    let linked = schedule::has_links(t);
    if !linked && t.columns.iter().all(|c| c.calc.is_none() && c.rules.follows.is_none()) {
        return Vec::new();
    }
    let lookups_on = follow != Follow::No;
    let off = if lookups_on { days_off(ctx, here) } else { Vec::new() };
    // Dates that follow other dates (D225) first: calculated columns read the days. The
    // warnings are at cells, in the text the table was read from.
    // An `after` that is a `choice(from …)` (D228): what a record waits for is in that table.
    let other = if linked && lookups_on {
        schedule::after_column(t)
            .and_then(|a| t.columns.get(a))
            .and_then(|c| c.from.clone())
            .and_then(|l| lookup_table(ctx, &l))
    } else {
        None
    };
    let mut planned: Vec<(bool, Found)> = if linked {
        schedule::resolve_with(t, &off, other.as_ref().map(|o| (&o.table, o.key)))
            .into_iter()
            .map(|f| (false, f))
            .collect()
    } else {
        Vec::new()
    };
    if t.columns.iter().all(|c| c.calc.is_none() && c.rules.follows.is_none()) {
        return planned;
    }
    let mut lookups: Vec<Option<calc::LookupTable>> = Vec::new();
    for c in &t.columns {
        let found = match (&c.from, lookups_on) {
            (Some(l), true) => lookup_table(ctx, l),
            _ => None,
        };
        lookups.push(found);
    }
    let related = if follow == Follow::All { Some(related_tables(ctx, t, me, here)) } else { None };
    let today = today(ctx).map(|d| d.key.div_euclid(86_400_000));
    planned.extend(calc::fill(t, &lookups, related.as_deref(), today, &off));
    planned
}

/// How far a data block's reading goes into other tables.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
enum Follow {
    /// Read for another's lookup: no lookups, no holidays, no totals.
    No,
    /// Read for another's totals (D139): lookups and holidays, no totals.
    Lookups,
    /// The block itself: everything.
    All,
}

impl From<bool> for Follow {
    fn from(follow: bool) -> Follow {
        if follow {
            Follow::All
        } else {
            Follow::No
        }
    }
}

/// The tables the totals of `t` read (D139), each with the column of it that points here.
fn related_tables(ctx: &mut PluginCtx<'_>, t: &Table, me: Me<'_>, here: Span) -> Vec<calc::Related> {
    let mut out = Vec::new();
    for source in calc::sources(t) {
        let found = related_table(ctx, t, &source, me, here);
        out.push(calc::Related { name: source, found });
    }
    out
}

/// One table a total reads: a data block of the document (`sum(jobs.total)`), or a data file
/// (`sum("data/picks.csv".points)`, D270). It is read with its lookups and calculated columns,
/// so a pick's points count, but without totals of its own. `Err` says why it cannot be used.
fn related_table(
    ctx: &mut PluginCtx<'_>,
    t: &Table,
    source: &str,
    me: Me<'_>,
    here: Span,
) -> Result<calc::RelatedTable, String> {
    let other = if is_data_path(source) {
        let (mut other, _, key, _) = load_file(ctx, source, here.start).map_err(|d| d.message)?;
        // The file's own problems are said where it is shown; here only its values count.
        let _ = resolve_lookups(ctx, &mut other, true);
        table::finish(&mut other);
        let _ =
            calculate(ctx, &mut other, Follow::Lookups, here, Me { name: None, file: Some(key.as_str()) });
        other
    } else {
        let p = ctx
            .peers("data")
            .into_iter()
            .find(|p| peer_name(p).as_deref() == Some(source))
            .ok_or_else(|| format!("unknown source '{source}'"))?;
        let info = parse_info(p.attr("info").unwrap_or(""), p.span.start);
        let block = Block { span: p.span, content: p.content };
        load_block_at(ctx, &block, &info, Follow::Lookups)
            .map_err(|_| format!("unknown source '{source}'"))?
            .table
            .clone()
    };
    if me.name.is_none() && me.file.is_none() {
        return Err(format!("this table needs a name for '{source}' to point at it"));
    }
    let mut link = None;
    for (i, c) in other.columns.iter().enumerate() {
        if let Some(l) = &c.from {
            if points_here(ctx, l, me) {
                link = Some(i);
                break;
            }
        }
    }
    let Some(link) = link else {
        return Err(format!("no column of '{source}' is a choice(from {})", me.wanted()));
    };
    let key = match other.columns.get(link).and_then(|c| c.from.as_ref()).and_then(|l| l.column.clone()) {
        Some(k) => t.column(&k),
        None => Some(0),
    };
    let Some(key) = key else {
        let who = me.name.or(me.file).unwrap_or("");
        return Err(format!("'{source}' points at a column '{who}' does not have"));
    };
    Ok(calc::RelatedTable { table: other, link, key })
}

/// The table a `from` column looks up (D111), and its key column, for calculated lookups.
fn lookup_table(ctx: &mut PluginCtx<'_>, l: &table::Lookup) -> Option<calc::LookupTable> {
    let t = if is_data_path(&l.source) {
        let (mut t, ..) = load_file(ctx, &l.source, l.at).ok()?;
        table::finish(&mut t);
        t
    } else {
        let p = ctx.peers("data").into_iter().find(|p| peer_name(p).as_deref() == Some(l.source.as_str()))?;
        let info = parse_info(p.attr("info").unwrap_or(""), p.span.start);
        let block = Block { span: p.span, content: p.content };
        load_block(ctx, &block, &info, false).ok()?.table.clone()
    };
    let key = match &l.column {
        Some(name) => t.column(name)?,
        None => 0,
    };
    Some(calc::LookupTable { table: t, key })
}

/// Reads a data block's records, once per parse: the block's own render and every view of it
/// share the table (keyed by the file, the block's place and text, and `follow`).
fn load_block(ctx: &mut PluginCtx<'_>, b: &Block, info: &Info, follow: bool) -> Result<Rc<Loaded>, Missing> {
    load_block_at(ctx, b, info, Follow::from(follow))
}

fn load_block_at(
    ctx: &mut PluginCtx<'_>,
    b: &Block,
    info: &Info,
    follow: Follow,
) -> Result<Rc<Loaded>, Missing> {
    let src = ctx.source;
    let (line_start, _) = line_around(src, b.span.start);
    let mut h = std::collections::hash_map::DefaultHasher::new();
    (
        src.as_ptr() as usize,
        src.len(),
        b.span.start,
        b.span.end,
        b.content.map(|c| (c.start, c.end)),
        info.base,
        follow,
    )
        .hash(&mut h);
    src.get(line_start..b.span.end).unwrap_or("").hash(&mut h);
    let key = h.finish();
    if let Some(hit) = ctx.scratch().and_then(|s| s.get::<Loaded>("data-block", key)) {
        return Ok(hit);
    }
    let loaded = Rc::new(read_block(ctx, b, info, follow)?);
    // Working days read the document's holidays and may warn while doing so (`days_off`):
    // a load that could warn is not kept, so the warning comes every time, as before.
    let holidays = ctx.settings.values.iter().any(|(k, _)| k == "holidays");
    let warns = follow == Follow::All
        && holidays
        && (loaded.table.columns.iter().any(|c| c.calc.is_some())
            || loaded.table.records.iter().any(|r| r.cells.iter().any(|c| c.linked.is_some())));
    if !warns {
        if let Some(s) = ctx.scratch() {
            s.put("data-block", key, Rc::clone(&loaded));
        }
    }
    Ok(loaded)
}

fn read_block(ctx: &mut PluginCtx<'_>, b: &Block, info: &Info, level: Follow) -> Result<Loaded, Missing> {
    let src = ctx.source;
    let follow = level != Follow::No;
    let own = info.name.as_ref().map(|(n, _)| n.clone());
    let mut doc = Vec::new();
    let (line_start, _) = line_around(src, b.span.start);
    let prefix = src.get(line_start..b.span.start).unwrap_or("");
    let body = b.content.unwrap_or(Span::empty(b.span.end));
    let lines: Vec<Line> =
        if b.content.is_some() { table::lines_of(src, body.start, body.end, prefix) } else { Vec::new() };
    if let Some((path, at)) = &info.from {
        let at = info.base + at;
        if path == "sqlite" {
            let e = Diag::warn(at, "unknown source 'sqlite' (reserved for a future read-only connector)");
            return Err(Missing { doc, error: Some(e) });
        }
        if !is_data_path(path) {
            return read_query(ctx, b, info, level, path, at, &lines);
        }
        let (mut t, format, key, text) = match load_file(ctx, path, at) {
            Ok(x) => x,
            Err(e) => return Err(Missing { doc, error: Some(e) }),
        };
        let mut doc_found = Vec::new();
        if let Some(l) = lines.iter().find(|l| !src.get(l.start..l.end).unwrap_or("").trim().is_empty()) {
            let s = src.get(l.start..l.end).unwrap_or("");
            let (s, base) = match s.strip_prefix('%') {
                Some(r) => (r, l.start + 1),
                None => (s, l.start),
            };
            doc_found = table::apply_types(&mut t, &table::header_line_fields(s, base));
        }
        for (in_doc, f) in resolve_lookups(ctx, &mut t, follow) {
            if in_doc {
                doc_found.push(f);
            } else {
                t.header_found.push(f);
            }
        }
        table::finish(&mut t);
        for (in_doc, f) in
            calculate(ctx, &mut t, level, b.span, Me { name: own.as_deref(), file: Some(key.as_str()) })
        {
            if in_doc {
                doc_found.push(f);
            } else {
                t.header_found.push(f);
            }
        }
        doc_found.sort_by_key(|f| f.at);
        t.header_found.sort_by_key(|f| f.at);
        let mut found = std::mem::take(&mut t.header_found);
        found.append(&mut t.found);
        let body = Span::new(0, text.len());
        doc.clear();
        return Ok(Loaded {
            table: t,
            format,
            file: Some(key.clone()),
            body,
            doc,
            doc_found,
            file_found: Some((key, text, found)),
            origin: None,
            worked_out: false,
        });
    }
    let format = info.format.unwrap_or_else(|| table::sniff(src, &lines));
    let mut t = table::read(src, &lines, format);
    let lookups = resolve_lookups(ctx, &mut t, follow);
    t.header_found.extend(lookups.into_iter().map(|(_, f)| f));
    table::finish(&mut t);
    let calcs = calculate(ctx, &mut t, level, b.span, Me { name: own.as_deref(), file: None });
    t.header_found.extend(calcs.into_iter().map(|(_, f)| f));
    t.header_found.sort_by_key(|f| f.at);
    let mut found = std::mem::take(&mut t.header_found);
    found.append(&mut t.found);
    Ok(Loaded {
        table: t,
        format,
        file: None,
        body,
        doc,
        doc_found: found,
        file_found: None,
        origin: None,
        worked_out: false,
    })
}

/// A query (D155): `data NAME from OTHER where TEST`. The block holds no records of its own:
/// it is the records of another source of the document that pass the test, under a name, so
/// views, charts and forms can be made of them. They stay the other source's records: an edit
/// goes to its lines. The body may hold one header line, as a `from FILE` block's does, to
/// give types, rules and calculated columns of its own.
fn read_query(
    ctx: &mut PluginCtx<'_>,
    b: &Block,
    info: &Info,
    level: Follow,
    name: &str,
    at: usize,
    lines: &[Line],
) -> Result<Loaded, Missing> {
    let src = ctx.source;
    let missing = |message: String| Missing { doc: Vec::new(), error: Some(Diag::warn(at, message)) };
    let peer = ctx
        .peers("data")
        .into_iter()
        .find(|p| p.span != b.span && peer_name(p).as_deref() == Some(name))
        .ok_or_else(|| {
            // A query that names itself has a source of that name: say what is wrong with it.
            let itself = info.name.as_ref().is_some_and(|(n, _)| n == name);
            missing(if itself {
                format!("'{name}' cannot take its records from itself")
            } else {
                format!("unknown source '{name}'")
            })
        })?;
    if DEPTH.with(std::cell::Cell::get) >= 6 {
        return Err(missing(format!("'{name}' {CIRCLE}")));
    }
    let pinfo_text = peer.attr("info").unwrap_or("").to_string();
    let pinfo = parse_info(&pinfo_text, info_base(src, peer.span, &pinfo_text));
    let pblock = Block { span: peer.span, content: peer.content };
    DEPTH.with(|d| d.set(d.get() + 1));
    let loaded = load_block_at(ctx, &pblock, &pinfo, level);
    DEPTH.with(|d| d.set(d.get().saturating_sub(1)));
    let from = match loaded {
        Ok(from) => from,
        // Two sources that take their records from each other: said once, where it was asked.
        Err(m) if m.error.as_ref().is_some_and(|d| d.message.ends_with(CIRCLE)) => {
            if DEPTH.with(std::cell::Cell::get) > 0 {
                return Err(m);
            }
            return Err(missing(format!("'{name}' {CIRCLE}")));
        }
        // The other block says what is wrong with it.
        Err(_) => return Err(Missing { doc: Vec::new(), error: None }),
    };
    let mut t = from.table.clone();
    t.header_found.clear();
    t.found.clear();
    let mut doc = Vec::new();
    let mut doc_found = Vec::new();
    // The body's one line: types, rules and calculated columns of the query's own. On a query
    // that totals (`per`), it speaks of the totals, so it is read after them.
    let own = info.name.as_ref().map(|(n, _)| n.clone());
    // A query that lists keeps the other source's records, so a file that holds them is its
    // file too (D270); totals are worked out here and kept nowhere.
    let file = if info.per.is_none() { from.file.clone() } else { None };
    let own_header = |ctx: &mut PluginCtx<'_>, t: &mut Table, doc_found: &mut Vec<Found>| {
        let Some(l) = lines.iter().find(|l| !src.get(l.start..l.end).unwrap_or("").trim().is_empty()) else {
            return;
        };
        let s = src.get(l.start..l.end).unwrap_or("");
        let (s, base) = match s.strip_prefix('%') {
            Some(r) => (r, l.start + 1),
            None => (s, l.start),
        };
        *doc_found = table::apply_types(t, &table::header_line_fields(s, base));
        table::finish(t);
        for (_, f) in calculate(ctx, t, level, b.span, Me { name: own.as_deref(), file: file.as_deref() }) {
            doc_found.push(f);
        }
        doc_found.append(&mut t.header_found);
        t.found.clear();
        doc_found.sort_by_key(|f| f.at);
    };
    if info.per.is_none() {
        own_header(ctx, &mut t, &mut doc_found);
    }
    if let Some((start, end)) = info.filter {
        let toks = info.tokens.get(start..end).unwrap_or(&[]);
        if toks.is_empty() {
            doc.push(Diag::warn(at, "'where' needs a test"));
        } else {
            match filter::parse(toks, &info.text, &t) {
                Ok(f) => {
                    let today = today(ctx);
                    let off = days_off(ctx, b.span);
                    let keep: Vec<bool> = t
                        .records
                        .iter()
                        .map(|r| f.terms.iter().all(|(_, e)| filter::eval(e, r, &t, today, &off)))
                        .collect();
                    let mut keep = keep.into_iter();
                    t.records.retain(|_| keep.next().unwrap_or(true));
                }
                Err(p) => doc.push(Diag::warn(info.base + p.at, format!("where: {}", p.message))),
            }
        }
    }
    // Totals (D156): the records are worked out here, so they are nobody's lines to edit.
    if let Some(per) = &info.per {
        if let Some(mut totals) = summarise(&t, info, per, b.span.end, &mut doc) {
            own_header(ctx, &mut totals, &mut doc_found);
            return Ok(Loaded {
                table: totals,
                format: from.format,
                file: None,
                body: Span::empty(b.span.end),
                doc,
                doc_found,
                file_found: None,
                origin: None,
                worked_out: true,
            });
        }
    }
    Ok(Loaded {
        table: t,
        format: from.format,
        file: from.file.clone(),
        body: from.body,
        doc,
        doc_found,
        file_found: None,
        // A query of a query still names where the records are.
        origin: if from.worked_out { None } else { from.origin.clone().or_else(|| peer_name(&peer)) },
        worked_out: from.worked_out,
    })
}

/// Emits file problems once per parse and per file (D80).
fn report_file(ctx: &mut PluginCtx<'_>, file: Option<&(String, String, Vec<Found>)>) {
    let Some((key, text, found)) = file else { return };
    if !ctx.first_time(&format!("data-file:{key}")) {
        return;
    }
    for f in found {
        let sev = if f.error { Severity::Error } else { Severity::Warning };
        ctx.diagnostic_in(key, text, sev, Span::empty(f.at), f.message.clone());
    }
}

fn found_diags(found: &[Found]) -> Vec<Diag> {
    found
        .iter()
        .map(|f| Diag {
            severity: if f.error { Severity::Error } else { Severity::Warning },
            at: f.at,
            message: f.message.clone(),
        })
        .collect()
}

/// The document's days off (`set holidays SOURCE`, D119): the first date column of a data block
/// or file, one day a row, or a span to a date column called `to`. Sorted day numbers. The first
/// view or data block of the document reports a source that cannot be read, at the `set` line.
fn days_off(ctx: &mut PluginCtx<'_>, here: Span) -> Vec<i64> {
    let Some(source) =
        ctx.settings.values.iter().rev().find(|(k, _)| k == "holidays").map(|(_, v)| v.trim().to_string())
    else {
        return Vec::new();
    };
    let at = set_line(ctx.source, "holidays").unwrap_or(here.start);
    let table: Option<Rc<Table>> = if is_data_path(&source) {
        load_file(ctx, &source, at).ok().map(|(mut t, ..)| {
            table::finish(&mut t);
            Rc::new(t)
        })
    } else {
        let peer = ctx.peers("data").into_iter().find(|p| peer_name(p).as_deref() == Some(source.as_str()));
        peer.and_then(|p| {
            let info = parse_info(p.attr("info").unwrap_or(""), p.span.start);
            let block = Block { span: p.span, content: p.content };
            load_block(ctx, &block, &info, false).ok().map(|l| Rc::new(l.table.clone()))
        })
    };
    let Some(t) = table else {
        let first = ["view", "data"].iter().flat_map(|k| ctx.peers(k)).map(|p| p.span.start).min();
        if first.map_or(true, |f| f == here.start) {
            ctx.diagnostic(Severity::Warning, Span::empty(at), format!("unknown source '{source}'"));
        }
        return Vec::new();
    };
    let Some(from) = t.columns.iter().position(|c| c.ty == ColType::Date) else { return Vec::new() };
    let to = t.columns.iter().position(|c| c.ty == ColType::Date && c.name.eq_ignore_ascii_case("to"));
    let day = |v: &str| DateVal::parse(v.trim()).map(|d| d.key.div_euclid(86_400_000));
    let mut out = Vec::new();
    for r in &t.records {
        let Some(a) = day(t.cell(r, from)) else { continue };
        let b = to
            .filter(|&c| c != from)
            .and_then(|c| day(t.cell(r, c)))
            .filter(|&b| b >= a && b - a < 400)
            .unwrap_or(a);
        out.extend(a..=b);
    }
    out.sort_unstable();
    out.dedup();
    out
}

/// Where `set KEY` is written in the document's own text, if it is.
fn set_line(src: &str, key: &str) -> Option<usize> {
    let mut at = 0;
    for line in src.split_inclusive('\n') {
        let t = line.trim_start();
        if let Some(rest) = t.strip_prefix("set") {
            if rest.starts_with([' ', '\t']) && rest.split_whitespace().next() == Some(key) {
                return Some(at + (line.len() - t.len()));
            }
        }
        at += line.len();
    }
    None
}

/// The host's date for `today` (D81).
fn today(ctx: &PluginCtx<'_>) -> Option<DateVal> {
    ctx.vars.iter().find(|(k, _)| k == "today").and_then(|(_, v)| DateVal::parse(v))
}

/// The kind and key columns after the D80 fallbacks (and D104's ranges), with their warnings.
fn plan(t: &Table, spec: &Spec, base: usize, default: Kind, diags: &mut Vec<Diag>) -> Plan {
    let kind = spec.kind.unwrap_or(default);
    let is_date = |c: usize| t.columns.get(c).is_some_and(|col| col.ty == ColType::Date);
    let name = |c: usize| t.columns.get(c).map_or("", |col| col.name.as_str()).to_string();
    // `to COLUMN`: the end of a range, a date column (D104).
    let to = |by: usize, diags: &mut Vec<Diag>, guess: bool| -> Option<usize> {
        match spec.to {
            Some(c) if is_date(c) => Some(c),
            Some(c) => {
                diags.push(Diag::warn(base + spec.to_at, format!("'{}' is not a date column", name(c))));
                None
            }
            None if guess => {
                t.columns.iter().enumerate().position(|(i, col)| i != by && col.ty == ColType::Date)
            }
            None => None,
        }
    };
    match kind {
        Kind::Board => {
            let by = spec.by.or_else(|| t.columns.iter().position(|c| matches!(c.ty, ColType::Choice(_))));
            match by {
                // `group` puts the cards in lanes across the columns (D249).
                Some(c) => Plan { kind, by: Some(c), to: None, group: spec.group.filter(|g| *g != c) },
                None => {
                    diags.push(Diag::warn(base + spec.kind_at, "'board' needs 'by COLUMN'"));
                    Plan { kind: Kind::Table, by: None, to: None, group: spec.group }
                }
            }
        }
        Kind::Calendar | Kind::Gantt | Kind::Heat => {
            let by = spec.by.or_else(|| t.columns.iter().position(|c| c.ty == ColType::Date));
            match by {
                Some(c) if is_date(c) => {
                    let end = to(c, diags, kind == Kind::Gantt);
                    Plan {
                        kind,
                        by: Some(c),
                        to: end,
                        group: if kind == Kind::Gantt { spec.group } else { None },
                    }
                }
                Some(c) => {
                    diags.push(Diag::warn(base + spec.by_at, format!("'{}' is not a date column", name(c))));
                    Plan { kind: Kind::Table, by: None, to: None, group: spec.group }
                }
                None => {
                    diags.push(Diag::warn(
                        base + spec.kind_at,
                        format!("'{}' needs 'by COLUMN'", kind.name()),
                    ));
                    Plan { kind: Kind::Table, by: None, to: None, group: spec.group }
                }
            }
        }
        Kind::Chart => {
            // The categories (D134): `by`, else `group` alone, else the first choice column,
            // else the first date column, else the first column. `group` beside `by` adds series.
            let (by, group) = match (spec.by, spec.group) {
                (Some(b), g) => (b, g),
                (None, Some(g)) => (g, None),
                (None, None) => {
                    let first = t
                        .columns
                        .iter()
                        .position(|c| matches!(c.ty, ColType::Choice(_)))
                        .or_else(|| t.columns.iter().position(|c| c.ty == ColType::Date))
                        .unwrap_or(0);
                    (first, None)
                }
            };
            if let Some(p) = spec.period {
                if spec.by.is_some() && !is_date(by) {
                    diags.push(Diag::warn(
                        base + spec.by_at,
                        format!("'{}' is not a date column, so '{}' does not apply", name(by), p.name()),
                    ));
                }
            }
            for &(agg, c) in &spec.totals {
                if let (spec::Agg::Min | spec::Agg::Max, Some(c)) = (agg, c) {
                    if is_date(c) {
                        diags.push(Diag::warn(
                            base + spec.kind_at,
                            format!(
                                "a chart leaves out '{} {}': it is not a number column",
                                agg.name(),
                                name(c)
                            ),
                        ));
                    }
                }
            }
            Plan { kind, by: Some(by), to: None, group }
        }
        // Pins are coloured by `by`, else by the first choice column (D219).
        Kind::Map => Plan {
            kind,
            by: spec.by.or_else(|| t.columns.iter().position(|c| matches!(c.ty, ColType::Choice(_)))),
            to: None,
            group: None,
        },
        // Steps are coloured by `by` (else the first choice column that is not the lanes), and
        // `group` makes lanes (D222).
        Kind::Flow => Plan {
            kind,
            by: spec.by.or_else(|| {
                t.columns
                    .iter()
                    .enumerate()
                    .position(|(i, c)| matches!(c.ty, ColType::Choice(_)) && Some(i) != spec.group)
            }),
            to: None,
            group: spec.group,
        },
        _ => Plan { kind, by: None, to: None, group: spec.group.or(spec.by) },
    }
}

fn missing_html(src: &str, span: Span) -> String {
    let mut out = String::from("<p class=\"self-view-missing\">");
    push_escaped_text(&mut out, src.get(span.start..span.end).unwrap_or(""));
    out.push_str("</p>");
    out
}

fn emit(ctx: &mut PluginCtx<'_>, diags: Vec<Diag>) {
    for d in diags {
        ctx.diagnostic(d.severity, Span::empty(d.at), d.message);
    }
}

/// Parses view options (`toks`) against the table, positions made absolute with `base`.
fn options(toks: &[Token], text: &str, t: &Table, base: usize, diags: &mut Vec<Diag>) -> Spec {
    let (spec, problems) = spec::parse(toks, text, t);
    diags.extend(problems.into_iter().map(|p| Diag::warn(base + p.at, p.message)));
    spec
}

fn inline_warning(ctx: &mut PluginCtx<'_>, node: &Node, what: &str) -> Option<PluginOutput> {
    if matches!(ctx.made_by, MadeBy::Inline | MadeBy::Word) {
        ctx.diagnostic(Severity::Warning, node.span, format!("{what} needs a line or block rule"));
        return Some(PluginOutput::Text(ctx.source_text(node.span).to_string()));
    }
    None
}

/// The node's content span (its one verbatim text child).
fn content_span(node: &Node) -> Option<Span> {
    match node.children.as_slice() {
        [only] if only.kind == selfscribe_core::NodeKind::Text => Some(only.span),
        _ => None,
    }
}

/// The info text's start in the source: found on the opening line, else the node start.
fn info_base(src: &str, span: Span, info: &str) -> usize {
    let (_, end) = line_around(src, span.start);
    let line = src.get(span.start..end).unwrap_or("");
    if info.is_empty() {
        return span.start;
    }
    line.find(info).map_or(span.start, |i| span.start + i)
}

impl Plugin for Data {
    fn name(&self) -> &'static str {
        "data"
    }

    fn render(&self, node: &Node, ctx: &mut PluginCtx<'_>) -> PluginOutput {
        if let Some(out) = inline_warning(ctx, node, "data") {
            return out;
        }
        let src = ctx.source;
        let info_text = node.attr("info").unwrap_or("").to_string();
        let base = info_base(src, node.span, &info_text);
        let info = parse_info(&info_text, base);
        let block = Block { span: node.span, content: content_span(node) };
        let mut diags = Vec::new();
        let mut name = None;
        if let Some((n, at)) = &info.name {
            if !name_ok(n) {
                diags.push(Diag::warn(base + at, format!("invalid data name '{n}'")));
            } else {
                let earlier = ctx
                    .peers("data")
                    .into_iter()
                    .any(|p| p.span.start < node.span.start && peer_name(&p).as_deref() == Some(n));
                if earlier {
                    diags.push(Diag::warn(base + at, format!("duplicate data name '{n}'")));
                }
                name = Some(n.clone());
            }
        }
        let opener = block.opener(src);
        let loaded = match load_block(ctx, &block, &info, true) {
            Ok(l) => l,
            Err(m) => {
                diags.extend(m.doc);
                diags.extend(m.error);
                emit(ctx, diags);
                return PluginOutput::Raw(missing_html(src, opener));
            }
        };
        diags.extend(loaded.doc.iter().cloned());
        let rest = info.tokens.get(info.rest..).unwrap_or(&[]);
        let mut spec = options(rest, &info_text, &loaded.table, base, &mut diags);
        form_records(ctx, &mut spec, &loaded.table, name.as_deref(), base, &mut diags);
        link_records(ctx, &mut spec, &loaded.table, base, &mut diags);
        start_targets(ctx, &mut spec, &loaded.table, name.as_deref(), &mut diags);
        // Totals a query worked out (D156) are nobody's lines to edit.
        spec.readonly |= loaded.worked_out;
        let plan = plan(&loaded.table, &spec, base, Kind::Table, &mut diags);
        diags.extend(found_diags(&loaded.doc_found));
        emit(ctx, diags);
        report_file(ctx, loaded.file_found.as_ref());
        if plan.kind == Kind::Hidden {
            return PluginOutput::Nothing;
        }
        let source = Source {
            // A query's records are another source's (D155).
            query: loaded.origin.as_ref().and(name.as_deref()),
            name: loaded.origin.as_deref().or(name.as_deref()),
            file: loaded.file.as_deref(),
            format: loaded.format,
            body: loaded.body,
            view: opener,
        };
        let today = today(ctx);
        let off = days_off(ctx, node.span);
        let attrs = attrs_without_info(node);
        let wrap = Wrapper { classes: &node.classes, attrs: &attrs };
        // A form's table carries the records its columns pick from (D171).
        let peeked = (plan.kind == Kind::Form).then(|| {
            let mut t = loaded.table.clone();
            form_peeks(ctx, &mut t);
            t
        });
        let page = figures::PageLook::from_settings(&ctx.settings.values);
        PluginOutput::Raw(render::render(
            peeked.as_ref().unwrap_or(&loaded.table),
            &spec,
            &plan,
            &source,
            &wrap,
            today,
            &off,
            &page,
        ))
    }
}

fn attrs_without_info(node: &Node) -> Vec<(selfscribe_core::Str, selfscribe_core::Str)> {
    node.attrs.iter().filter(|(k, _)| k.as_str() != "info").cloned().collect()
}

/// The name a data peer declares.
fn peer_name(p: &Peer) -> Option<String> {
    let info = p.attr("info")?;
    let t = tokenize(info);
    let first = t.first()?;
    if is_option(first) {
        return None;
    }
    first.text().map(str::to_string)
}

/// `text` with each `{{name}}` that has a value replaced by it: host data first (a mail merge's
/// row), then the document's settings (D49). A name with no value stays as written.
fn fill_fields(text: &str, ctx: &PluginCtx<'_>) -> String {
    if !text.contains("{{") {
        return text.to_string();
    }
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(a) = rest.find("{{") {
        let Some(inside) = rest.get(a + 2..) else { break };
        let Some(b) = inside.find("}}") else { break };
        let (Some(before), Some(name), Some(field), Some(after)) =
            (rest.get(..a), inside.get(..b), rest.get(a..a + 2 + b + 2), inside.get(b + 2..))
        else {
            break;
        };
        let name = name.trim();
        out.push_str(before);
        match ctx.var(name).filter(|v| !name.is_empty() && !v.trim().is_empty()) {
            Some(v) => out.push_str(v.trim()),
            None => out.push_str(field),
        }
        rest = after;
    }
    out.push_str(rest);
    out
}

impl Plugin for View {
    fn name(&self) -> &'static str {
        "view"
    }

    fn render(&self, node: &Node, ctx: &mut PluginCtx<'_>) -> PluginOutput {
        if let Some(out) = inline_warning(ctx, node, "view") {
            return out;
        }
        let src = ctx.source;
        // `{{name}}` in the line is the document's value of that name: a template filled row
        // by row can filter by the row (`filter model = {{slug}}`).
        let text = fill_fields(&node.text_content(), ctx);
        let base = content_span(node)
            .filter(|s| src.get(s.start..s.end) == Some(text.as_str()))
            .map_or(node.span.start, |s| s.start);
        let toks = tokenize(&text);
        let line = if node.made_by == MadeBy::Block {
            Block { span: node.span, content: None }.opener(src)
        } else {
            node.span
        };
        let mut diags = Vec::new();
        let Some(first) = toks.first().filter(|t| t.text().is_some()) else {
            ctx.diagnostic(Severity::Warning, Span::empty(node.span.start), "view needs a source");
            return PluginOutput::Raw(missing_html(src, line));
        };
        let at = base + first.start;
        let word = first.text().unwrap_or("").to_string();
        // The records, the source's name, and what its block says for all its views (D154).
        type Found = (Rc<Loaded>, Option<String>, Option<Spec>);
        let loaded: Result<Found, Missing> = if word == "sqlite" && matches!(first.tok, Tok::Word(_)) {
            Err(Missing {
                doc: Vec::new(),
                error: Some(Diag::warn(
                    at,
                    "unknown source 'sqlite' (reserved for a future read-only connector)",
                )),
            })
        } else if is_data_path(&word) {
            match load_file(ctx, &word, at) {
                Ok((mut t, format, key, ftext)) => {
                    let lookups = resolve_lookups(ctx, &mut t, true);
                    t.header_found.extend(lookups.into_iter().map(|(_, f)| f));
                    table::finish(&mut t);
                    let calcs = calculate(
                        ctx,
                        &mut t,
                        Follow::All,
                        node.span,
                        Me { name: None, file: Some(key.as_str()) },
                    );
                    t.header_found.extend(calcs.into_iter().map(|(_, f)| f));
                    t.header_found.sort_by_key(|f| f.at);
                    let mut found = std::mem::take(&mut t.header_found);
                    found.append(&mut t.found);
                    let body = Span::new(0, ftext.len());
                    let l = Loaded {
                        table: t,
                        format,
                        file: Some(key.clone()),
                        body,
                        doc: Vec::new(),
                        doc_found: Vec::new(),
                        file_found: Some((key, ftext, found)),
                        origin: None,
                        worked_out: false,
                    };
                    Ok((Rc::new(l), None, None))
                }
                Err(e) => Err(Missing { doc: Vec::new(), error: Some(e) }),
            }
        } else {
            let peer = ctx.peers("data").into_iter().find(|p| peer_name(p).as_deref() == Some(word.as_str()));
            match peer {
                None => Err(Missing {
                    doc: Vec::new(),
                    error: Some(Diag::warn(at, format!("unknown source '{word}'"))),
                }),
                Some(p) => {
                    let info_text = p.attr("info").unwrap_or("").to_string();
                    let pbase = info_base(src, p.span, &info_text);
                    let info = parse_info(&info_text, pbase);
                    let block = Block { span: p.span, content: p.content };
                    match load_block(ctx, &block, &info, true) {
                        Ok(l) => {
                            // What the source says for all its views (D154): `readonly`,
                            // `locked`, `views`. Its problems are its own block's to report.
                            let rest = info.tokens.get(info.rest..).unwrap_or(&[]);
                            let (said, _) = spec::parse(rest, &info_text, &l.table);
                            Ok((l, Some(word.clone()), Some(said)))
                        }
                        Err(_) => Err(Missing { doc: Vec::new(), error: None }),
                    }
                }
            }
        };
        let (loaded, name, said) = match loaded {
            Ok(x) => x,
            Err(m) => {
                diags.extend(m.error);
                emit(ctx, diags);
                return PluginOutput::Raw(missing_html(src, line));
            }
        };
        let rest = toks.get(1..).unwrap_or(&[]);
        let mut spec = options(rest, &text, &loaded.table, base, &mut diags);
        form_records(ctx, &mut spec, &loaded.table, name.as_deref(), base, &mut diags);
        link_records(ctx, &mut spec, &loaded.table, base, &mut diags);
        // What a block already said for itself is not said again by its views.
        let mut quiet = Vec::new();
        start_targets(ctx, &mut spec, &loaded.table, name.as_deref(), &mut quiet);
        if let Some(said) = &said {
            spec.inherit(said);
        }
        spec.readonly |= loaded.worked_out;
        let plan = plan(&loaded.table, &spec, base, Kind::Table, &mut diags);
        emit(ctx, diags);
        report_file(ctx, loaded.file_found.as_ref());
        if plan.kind == Kind::Hidden {
            return PluginOutput::Nothing;
        }
        let source = Source {
            query: loaded.origin.as_ref().and(name.as_deref()),
            name: loaded.origin.as_deref().or(name.as_deref()),
            file: loaded.file.as_deref(),
            format: loaded.format,
            body: loaded.body,
            view: line,
        };
        let today = today(ctx);
        let off = days_off(ctx, node.span);
        let wrap = Wrapper { classes: &node.classes, attrs: &node.attrs };
        // A form's table carries the records its columns pick from (D171).
        let peeked = (plan.kind == Kind::Form).then(|| {
            let mut t = loaded.table.clone();
            form_peeks(ctx, &mut t);
            t
        });
        let page = figures::PageLook::from_settings(&ctx.settings.values);
        PluginOutput::Raw(render::render(
            peeked.as_ref().unwrap_or(&loaded.table),
            &spec,
            &plan,
            &source,
            &wrap,
            today,
            &off,
            &page,
        ))
    }
}

/// The records of the first data block of the file named `name`, for other plugins (D88).
#[cfg(feature = "cite")]
pub(crate) fn block_records(ctx: &mut PluginCtx<'_>, name: &str) -> Option<Table> {
    let peer = ctx.peers("data").into_iter().find(|p| peer_name(p).as_deref() == Some(name))?;
    let info = parse_info(peer.attr("info").unwrap_or(""), peer.span.start);
    let block = Block { span: peer.span, content: peer.content };
    load_block(ctx, &block, &info, false).ok().map(|l| l.table.clone())
}
