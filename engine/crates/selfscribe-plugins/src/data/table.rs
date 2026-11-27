//! Reading records from the text formats of D80: CSV, TSV, JSON, JSON Lines and records.

use super::calc::{self, Calc};
use super::json::{self, JNode, JVal};
use super::types::{
    header_field, list_items, parse_rules, split_rules, strict_bool, ColType, DateVal, Dec, Rules,
};
use selfscribe_core::Span;

/// The formats of D80.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Format {
    Csv,
    Tsv,
    Json,
    Jsonl,
    Records,
}

impl Format {
    pub fn name(self) -> &'static str {
        match self {
            Format::Csv => "csv",
            Format::Tsv => "tsv",
            Format::Json => "json",
            Format::Jsonl => "jsonl",
            Format::Records => "records",
        }
    }

    /// A format word written on a data block.
    pub fn from_word(w: &str) -> Option<Format> {
        match w {
            "csv" => Some(Format::Csv),
            "tsv" => Some(Format::Tsv),
            "json" => Some(Format::Json),
            "jsonl" => Some(Format::Jsonl),
            "records" => Some(Format::Records),
            _ => None,
        }
    }

    /// The format of a data file by extension (D80).
    #[allow(clippy::case_sensitive_file_extension_comparisons)]
    pub fn from_path(p: &str) -> Option<Format> {
        let lower = p.to_ascii_lowercase();
        let ext = lower.rsplit_once('.').map(|(_, e)| e)?;
        match ext {
            "csv" => Some(Format::Csv),
            "tsv" => Some(Format::Tsv),
            "json" => Some(Format::Json),
            "jsonl" => Some(Format::Jsonl),
            "rec" => Some(Format::Records),
            _ => None,
        }
    }
}

/// A column: its name and effective type.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Column {
    pub name: String,
    pub ty: ColType,
    /// Written in a header (validated) rather than inferred.
    pub declared: bool,
    /// Where a `choice(from …)` or `suggest(from …)` column takes its values (D111).
    pub from: Option<Lookup>,
    /// A calculated column's expression (D120): the records hold no field for it.
    pub calc: Option<Calc>,
    /// What the column must hold and what happens by itself (D153).
    pub rules: Rules,
    /// Where the records a `choice(from …)` column names are written (D157).
    pub links: Option<Links>,
}

/// At most this many values of a looked-up column carry where their record is (D157).
pub const MAX_LINKS: usize = 2000;

/// For a column that takes its values from another source: that source, the file its
/// records are in (`None`: this document), and where the record of each value starts.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Links {
    pub source: String,
    pub file: Option<String>,
    pub at: Vec<(String, usize)>,
    /// For records with no text to open (a table of a database, D162): the records
    /// themselves, so a view can show the one a value names.
    pub peek: Option<Peek>,
}

/// At most this many looked-up records are carried whole (D162).
pub const MAX_PEEK: usize = 200;

/// The first records of a looked-up source, in the order of `Links::at`.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Peek {
    pub columns: Vec<String>,
    pub records: Vec<Vec<String>>,
}

/// Whether a data file's key names a table of a database (`shop.sqlite/clients.csv`, D151).
pub fn is_table_key(key: &str) -> bool {
    let Some((db, table)) = key.rsplit_once('/') else { return false };
    let lower = db.to_ascii_lowercase();
    table.to_ascii_lowercase().ends_with(".csv")
        && [".sqlite", ".sqlite3", ".db", ".db3"].iter().any(|e| lower.ends_with(e))
}

/// `from NAME.COLUMN`, `from NAME`, `from PATH` or `from PATH COLUMN` (D111): a source and
/// one of its columns (the first when none is named).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Lookup {
    pub source: String,
    pub column: Option<String>,
    /// Where the header field starts.
    pub at: usize,
    /// The field is in the document (a `from` block's types) rather than in the text read.
    pub doc: bool,
}

impl Lookup {
    pub fn parse(s: &str, at: usize, doc: bool) -> Lookup {
        let s = s.trim();
        if let Some((source, column)) = s.split_once(char::is_whitespace) {
            return Lookup { source: source.to_string(), column: Some(column.trim().to_string()), at, doc };
        }
        let is_path = s.contains('/') || Format::from_path(s).is_some();
        match s.rsplit_once('.') {
            Some((source, column)) if !is_path && !source.is_empty() && !column.is_empty() => {
                Lookup { source: source.to_string(), column: Some(column.to_string()), at, doc }
            }
            _ => Lookup { source: s.to_string(), column: None, at, doc },
        }
    }
}

/// One cell: its text, where it starts (for diagnostics), whether it fails its type.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Cell {
    pub text: String,
    pub at: usize,
    pub bad: bool,
    /// A JSON array (for list inference).
    pub array: bool,
    /// The cell was written empty and holds what its column follows (`follows`, D175).
    pub followed: bool,
    /// The cell was written as a link to other dates (`+4wd`, `&+2d`, D225) and now holds the
    /// date it stands for; this is what was written.
    pub linked: Option<String>,
}

/// A record: its span in its text and one cell per column.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Record {
    pub span: Span,
    pub cells: Vec<Cell>,
}

/// A warning or error found while reading, at a byte offset of the text read.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Found {
    pub error: bool,
    pub at: usize,
    pub message: String,
}

impl Found {
    pub(super) fn warn(at: usize, message: impl Into<String>) -> Self {
        Found { error: false, at, message: message.into() }
    }
    fn error(at: usize, message: impl Into<String>) -> Self {
        Found { error: true, at, message: message.into() }
    }
}

/// What a source holds (D80).
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Table {
    pub columns: Vec<Column>,
    pub records: Vec<Record>,
    /// Header problems, in text order.
    pub header_found: Vec<Found>,
    /// Record and cell problems, in text order.
    pub found: Vec<Found>,
}

impl Table {
    /// The index of column `name`: exact, else the only one equal ignoring case (D80).
    pub fn column(&self, name: &str) -> Option<usize> {
        if let Some(i) = self.columns.iter().position(|c| c.name == name) {
            return Some(i);
        }
        let lower = name.to_lowercase();
        let mut hits = self.columns.iter().enumerate().filter(|(_, c)| c.name.to_lowercase() == lower);
        let first = hits.next()?;
        if hits.next().is_some() {
            None
        } else {
            Some(first.0)
        }
    }

    /// The cell of record `r` in column `c` (empty if missing).
    pub fn cell<'r>(&self, r: &'r Record, c: usize) -> &'r str {
        r.cells.get(c).map_or("", |x| x.text.as_str())
    }
}

/// A line of the text being read: `[start, end)`, without the line break and without the
/// block's indentation.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Line {
    pub start: usize,
    pub end: usize,
}

/// The lines of `text` in `[from, to)`, each with `prefix` removed where present.
pub fn lines_of(text: &str, from: usize, to: usize, prefix: &str) -> Vec<Line> {
    let mut out = Vec::new();
    let mut pos = from;
    while pos <= to && pos <= text.len() {
        let rest = text.get(pos..to).unwrap_or("");
        let len = rest.find('\n').unwrap_or(rest.len());
        let mut end = pos + len;
        if end > pos && text.as_bytes().get(end - 1) == Some(&b'\r') {
            end -= 1;
        }
        let line = text.get(pos..end).unwrap_or("");
        let start = if !prefix.is_empty() && line.starts_with(prefix) { pos + prefix.len() } else { pos };
        out.push(Line { start, end });
        if pos + len >= to {
            break;
        }
        pos += len + 1;
    }
    out
}

fn line_text(text: &str, l: Line) -> &str {
    text.get(l.start..l.end).unwrap_or("")
}

/// One field of a CSV or TSV line: its value and where it starts (D49, D66.2).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Field {
    pub value: String,
    pub at: usize,
}

/// Splits one line like `selfscribe_plugins::csv::parse_line`, keeping where each field starts.
pub fn split_fields(line: &str, base: usize, delimiter: char) -> Vec<Field> {
    let mut fields = Vec::new();
    let mut it = line.char_indices().peekable();
    loop {
        while it.peek().is_some_and(|&(_, c)| c != delimiter && (c == ' ' || c == '\t')) {
            it.next();
        }
        let at = base + it.peek().map_or(line.len(), |&(i, _)| i);
        let mut value = String::new();
        if it.peek().map(|&(_, c)| c) == Some('"') {
            it.next();
            while let Some((_, c)) = it.next() {
                if c == '"' {
                    if it.peek().map(|&(_, c)| c) == Some('"') {
                        it.next();
                        value.push('"');
                    } else {
                        break;
                    }
                } else {
                    value.push(c);
                }
            }
            let mut tail = String::new();
            while let Some(&(_, c)) = it.peek() {
                if c == delimiter {
                    break;
                }
                tail.push(c);
                it.next();
            }
            value.push_str(tail.trim());
        } else {
            while let Some(&(_, c)) = it.peek() {
                if c == delimiter {
                    break;
                }
                value.push(c);
                it.next();
            }
            value = value.trim().to_string();
        }
        fields.push(Field { value, at });
        if it.next().is_none() {
            return fields;
        }
    }
}

/// A header written as `NAME[:TYPE]` fields; problems at each field.
fn header_columns(fields: &[Field], found: &mut Vec<Found>) -> Vec<Column> {
    let mut cols: Vec<Column> = Vec::new();
    for f in fields {
        let (head, calc, after) = split_calc(f, false);
        let h = header_field(head);
        if let Some(word) = &h.unknown {
            found.push(Found::warn(f.at, format!("unknown type '{word}'")));
        }
        if cols.iter().any(|c| c.name == h.name) {
            found.push(Found::warn(f.at, format!("duplicate column '{}'", h.name)));
        }
        let declared = h.ty.is_some();
        let from = h.from.map(|r| Lookup::parse(&r, f.at, false));
        let mut rules = calc_rules(after, &h.name).unwrap_or(h.rules);
        rules.at = f.at;
        for e in rules.errors.drain(..) {
            found.push(Found::warn(f.at, e));
        }
        cols.push(Column {
            name: h.name,
            ty: h.ty.unwrap_or(ColType::Text),
            declared,
            from,
            calc,
            rules,
            links: None,
        });
    }
    cols
}

/// A header field's head (`NAME[:TYPE]`) and, for `NAME[:TYPE] = EXPRESSION`, its calculation
/// and the rules written after it (`points = a + b hidden`, D270). A field with rules after its
/// type (`NAME:TYPE when a = b then c`, D153) is not a calculation: its `=` belongs to the
/// rule's test.
fn split_calc(f: &Field, doc: bool) -> (&str, Option<Calc>, Option<&str>) {
    if split_rules(&f.value).is_some() {
        return (f.value.as_str(), None, None);
    }
    match calc::split(&f.value) {
        Some((head, text, off)) => {
            let (expr, after) = match calc::rules_at(text) {
                Some(at) => (text.get(..at).unwrap_or(text).trim_end(), text.get(at..)),
                None => (text, None),
            };
            (head, Some(Calc { text: expr.to_string(), at: f.at + off, doc }), after)
        }
        None => (f.value.as_str(), None, None),
    }
}

/// The rules written after a calculated column's expression (D270), with those it cannot have
/// taken off and said in its errors; `None` when nothing follows the expression.
fn calc_rules(after: Option<&str>, name: &str) -> Option<Rules> {
    let mut rules = parse_rules(after?);
    let off = rules.for_calculated(name);
    rules.errors.extend(off);
    Some(rules)
}

/// Splits a header line: tab-separated when it has a tab, else comma-separated.
pub fn header_line_fields(line: &str, base: usize) -> Vec<Field> {
    let delim = if line.contains('\t') { '\t' } else { ',' };
    split_fields(line, base, delim)
}

/// The format of a body with no format word (D80).
pub fn sniff(text: &str, lines: &[Line]) -> Format {
    let first = lines.iter().map(|l| line_text(text, *l)).find(|t| !t.trim().is_empty()).unwrap_or("");
    match first.trim_start().chars().next() {
        Some('[') => Format::Json,
        Some('{') => Format::Jsonl,
        _ if first.contains('\t') => Format::Tsv,
        _ => Format::Csv,
    }
}

/// Reads records in `format` from the given lines of `text`. Call [`finish`] next (after
/// [`apply_types`] when a `from` block gives types).
pub fn read(text: &str, lines: &[Line], format: Format) -> Table {
    match format {
        Format::Csv => read_delimited(text, lines, ','),
        Format::Tsv => read_delimited(text, lines, '\t'),
        Format::Json => read_json(text, lines),
        Format::Jsonl => read_jsonl(text, lines),
        Format::Records => read_records(text, lines),
    }
}

fn read_delimited(text: &str, lines: &[Line], delim: char) -> Table {
    let mut t = Table::default();
    let mut header = true;
    for l in lines {
        let s = line_text(text, *l);
        if s.trim().is_empty() {
            continue;
        }
        let fields = split_fields(s, l.start, delim);
        if header {
            header = false;
            t.columns = header_columns(&fields, &mut t.header_found);
            continue;
        }
        // A calculated column takes no field (D120): the fields fill the others in order.
        let data: Vec<usize> =
            (0..t.columns.len()).filter(|&c| t.columns.get(c).is_some_and(|c| c.calc.is_none())).collect();
        if fields.len() > data.len() {
            let at = fields.first().map_or(l.start, |f| f.at);
            t.found.push(Found::warn(
                at,
                format!("record has {} fields, header has {}", fields.len(), data.len()),
            ));
        }
        let mut cells: Vec<Cell> = vec![Cell { at: l.end, ..Cell::default() }; t.columns.len()];
        for (f, &c) in fields.into_iter().zip(&data) {
            if let Some(cell) = cells.get_mut(c) {
                *cell = Cell { text: f.value, at: f.at, ..Cell::default() };
            }
        }
        t.records.push(Record { span: Span::new(l.start, l.end), cells });
    }
    t
}

/// The optional `%` header line of JSON, JSON Lines and records bodies: its columns and the
/// lines after it.
fn percent_header<'l>(text: &str, lines: &'l [Line], t: &mut Table) -> &'l [Line] {
    let first = lines.iter().position(|l| !line_text(text, *l).trim().is_empty());
    let Some(i) = first else { return lines };
    let Some(l) = lines.get(i) else { return lines };
    let s = line_text(text, *l);
    let Some(rest) = s.strip_prefix('%') else { return lines };
    let base = l.start + 1;
    t.columns = header_columns(&header_line_fields(rest, base), &mut t.header_found);
    lines.get(i + 1..).unwrap_or(&[])
}

/// The column index for key `k`, adding an inferred column when it is new.
fn column_for(t: &mut Table, k: &str) -> usize {
    if let Some(i) = t.columns.iter().position(|c| c.name == k) {
        return i;
    }
    t.columns.push(Column {
        name: k.to_string(),
        ty: ColType::Text,
        declared: false,
        from: None,
        calc: None,
        rules: Rules::default(),
        links: None,
    });
    for r in &mut t.records {
        r.cells.push(Cell { at: r.span.end, ..Cell::default() });
    }
    t.columns.len() - 1
}

/// The text of a JSON value as a cell (D80).
fn json_text(text: &str, n: &JNode) -> String {
    match &n.v {
        JVal::Null => String::new(),
        JVal::Bool(b) => b.to_string(),
        JVal::Str(s) => s.clone(),
        JVal::Arr(items) => items.iter().map(|i| json_text(text, i)).collect::<Vec<_>>().join(", "),
        JVal::Num | JVal::Obj(_) => text.get(n.start..n.end).unwrap_or("").to_string(),
    }
}

fn json_record(text: &str, n: &JNode, t: &mut Table) {
    let JVal::Obj(members) = &n.v else {
        t.found.push(Found::warn(n.start, "record is not an object"));
        return;
    };
    let mut cells: Vec<Cell> = t.columns.iter().map(|_| Cell { at: n.end, ..Cell::default() }).collect();
    for (k, v) in members {
        let i = column_for(t, k);
        while cells.len() < t.columns.len() {
            cells.push(Cell { at: n.end, ..Cell::default() });
        }
        if let Some(c) = cells.get_mut(i) {
            *c = Cell {
                text: json_text(text, v),
                at: v.start,
                bad: false,
                array: matches!(v.v, JVal::Arr(_)),
                followed: false,
                linked: None,
            };
        }
    }
    t.records.push(Record { span: Span::new(n.start, n.end), cells });
}

fn read_json(text: &str, lines: &[Line]) -> Table {
    let mut t = Table::default();
    let rest = percent_header(text, lines, &mut t);
    let (Some(first), Some(last)) = (rest.first(), rest.last()) else { return t };
    let region = text.get(first.start..last.end).unwrap_or("");
    if region.trim().is_empty() {
        return t;
    }
    match json::parse(region, first.start) {
        Err(e) => t.found.push(Found::error(e.at, format!("invalid JSON: {}", e.message))),
        Ok(JNode { v: JVal::Arr(items), .. }) => {
            for n in &items {
                json_record(text, n, &mut t);
            }
        }
        Ok(n) => t.found.push(Found::error(n.start, "JSON data must be an array of objects")),
    }
    t
}

fn read_jsonl(text: &str, lines: &[Line]) -> Table {
    let mut t = Table::default();
    let rest = percent_header(text, lines, &mut t);
    for l in rest {
        let s = line_text(text, *l);
        if s.trim().is_empty() {
            continue;
        }
        match json::parse(s, l.start) {
            Err(e) => t.found.push(Found::error(e.at, format!("invalid JSON: {}", e.message))),
            Ok(n) => json_record(text, &n, &mut t),
        }
    }
    t
}

fn field_name_ok(k: &str) -> bool {
    let mut chars = k.chars();
    chars.next().is_some_and(|c| c.is_ascii_alphabetic() || c == '_')
        && chars.all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
}

fn read_records(text: &str, lines: &[Line]) -> Table {
    let mut t = Table::default();
    let rest = percent_header(text, lines, &mut t);
    let mut current: Option<(Span, Vec<(usize, Cell)>)> = None;
    let flush = |t: &mut Table, cur: &mut Option<(Span, Vec<(usize, Cell)>)>| {
        if let Some((span, fields)) = cur.take() {
            let mut cells: Vec<Cell> =
                t.columns.iter().map(|_| Cell { at: span.end, ..Cell::default() }).collect();
            for (i, c) in fields {
                if let Some(slot) = cells.get_mut(i) {
                    *slot = c;
                }
            }
            cells.resize_with(t.columns.len(), || Cell { at: span.end, ..Cell::default() });
            t.records.push(Record { span, cells });
        }
    };
    for l in rest {
        let s = line_text(text, *l);
        if s.trim().is_empty() {
            flush(&mut t, &mut current);
            continue;
        }
        if s.starts_with('#') {
            continue;
        }
        let parsed = s.split_once(':').filter(|(k, _)| field_name_ok(k));
        let Some((k, v)) = parsed else {
            t.found.push(Found::warn(l.start, "expected 'field: value'"));
            continue;
        };
        let lead = v.len() - v.trim_start().len();
        let at = l.start + k.len() + 1 + lead;
        let i = column_for(&mut t, k);
        let cell = Cell { text: v.trim().to_string(), at, ..Cell::default() };
        match &mut current {
            Some((span, fields)) => {
                if fields.iter().any(|(j, _)| *j == i) {
                    t.found.push(Found::warn(l.start, format!("duplicate field '{k}' in record")));
                } else {
                    fields.push((i, cell));
                }
                *span = Span::new(span.start, l.end);
            }
            None => current = Some((Span::new(l.start, l.end), vec![(i, cell)])),
        }
    }
    flush(&mut t, &mut current);
    t
}

/// Infers undeclared columns and marks bad cells of declared ones (D80), adding the cell
/// warnings; then puts every problem in text order.
pub fn finish(t: &mut Table) {
    for (ci, col) in t.columns.iter_mut().enumerate() {
        if col.calc.is_some() {
            continue;
        }
        let values = t.records.iter().filter_map(|r| r.cells.get(ci)).filter(|c| !c.text.trim().is_empty());
        if col.declared {
            for r in &mut t.records {
                let Some(c) = r.cells.get_mut(ci) else { continue };
                let v = c.text.trim();
                if !v.is_empty() && !col.ty.accepts(v) {
                    c.bad = true;
                    let msg = col.ty.bad_message(v, &col.name);
                    if !msg.is_empty() {
                        t.found.push(Found::warn(c.at, msg));
                    }
                }
            }
            continue;
        }
        let cells: Vec<&Cell> = values.collect();
        col.ty = if cells.is_empty() {
            ColType::Text
        } else if cells.iter().all(|c| c.array) {
            ColType::List
        } else if cells.iter().all(|c| Dec::parse(&c.text).is_some()) {
            ColType::Number
        } else if cells
            .iter()
            .all(|c| DateVal::parse(&c.text).is_some() || super::schedule::parse_link(&c.text).is_some())
            && (cells.iter().any(|c| DateVal::parse(&c.text).is_some())
                || super::schedule::date_name(&col.name))
        {
            // A plan's dates may be links to others (`&+2d`, D225): with one real date, or a
            // name that says dates (`end`), so a column of votes (`+1`) stays text.
            ColType::Date
        } else if cells.iter().all(|c| strict_bool(&c.text)) {
            ColType::Bool
        } else {
            ColType::Text
        };
    }
    check_rules(t);
    let problems = rule_problems(t, false);
    t.header_found.extend(problems);
    t.found.sort_by_key(|f| f.at);
}

/// Applies a header of types (a `from` block's body) to a file's columns by name; returns
/// problems at the header's fields.
pub fn apply_types(t: &mut Table, fields: &[Field]) -> Vec<Found> {
    let mut found = Vec::new();
    for f in fields {
        if f.value.trim().is_empty() {
            continue;
        }
        let (head, calc, after) = split_calc(f, true);
        let h = header_field(head);
        if let Some(word) = &h.unknown {
            found.push(Found::warn(f.at, format!("unknown type '{word}'")));
        }
        // A calculated column (D120) joins the file's columns, with the rules after it (D270).
        if calc.is_some() {
            let mut rules = calc_rules(after, &h.name).unwrap_or_default();
            rules.at = f.at;
            rules.doc = true;
            found.extend(rules.errors.drain(..).map(|e| Found::warn(f.at, e)));
            t.columns.push(Column {
                name: h.name,
                ty: h.ty.clone().unwrap_or(ColType::Text),
                declared: h.ty.is_some(),
                from: None,
                calc,
                rules,
                links: None,
            });
            for r in &mut t.records {
                r.cells.push(Cell::default());
            }
            continue;
        }
        let Some(i) = t.column(&h.name) else {
            found.push(Found::warn(f.at, format!("unknown column '{}'", h.name)));
            continue;
        };
        if let (Some(ty), Some(col)) = (h.ty, t.columns.get_mut(i)) {
            col.ty = ty;
            col.declared = true;
            col.from = h.from.map(|r| Lookup::parse(&r, f.at, true));
            // Rules for a file's or a database table's column are written here too (D153).
            let mut rules = h.rules;
            rules.at = f.at;
            rules.doc = true;
            found.extend(rules.errors.drain(..).map(|e| Found::warn(f.at, e)));
            col.rules = rules;
        }
    }
    found.extend(rule_problems(t, true));
    found
}

/// The test of a `when` rule (D153), read against the table's columns.
pub fn when_test(t: &Table, test: &str) -> Result<super::filter::Expr, String> {
    let toks = super::spec::tokenize(test);
    match super::filter::parse(&toks, test, t) {
        Ok(f) => {
            let mut terms: Vec<super::filter::Expr> = f.terms.into_iter().map(|(_, e)| e).collect();
            if terms.len() == 1 {
                terms.pop().ok_or_else(|| "empty test".to_string())
            } else {
                Ok(super::filter::Expr::And(terms))
            }
        }
        Err(e) => Err(e.message),
    }
}

/// Rules that cannot work (D153): a `when` test that does not read, a default or a set value
/// that does not fit the column. `doc` chooses the rules written in the document (a `from`
/// block's header) or those in the text read.
fn rule_problems(t: &Table, doc: bool) -> Vec<Found> {
    let mut out = Vec::new();
    // A date takes short forms (`today`, `2w`), read where it is typed: not checked here.
    let fits =
        |col: &Column, v: &str| v.trim().is_empty() || col.ty == ColType::Date || col.ty.accepts(v.trim());
    for col in &t.columns {
        let r = &col.rules;
        if r.doc != doc || !r.any() {
            continue;
        }
        if let Some(v) = r.default.as_deref().filter(|v| !fits(col, v)) {
            out.push(Found::warn(r.at, format!("default '{v}' does not fit column '{}'", col.name)));
        }
        if let Some(Err(message)) = r.starts.as_ref().map(|(test, _)| when_test(t, test)) {
            out.push(Found::warn(r.at, format!("on: {message} (column '{}')", col.name)));
        }
        if let Some(Err(message)) = r.only.as_deref().map(|test| when_test(t, test)) {
            out.push(Found::warn(r.at, format!("if: {message} (column '{}')", col.name)));
        }
        if let Some(w) = &r.when {
            if let Err(message) = when_test(t, &w.test) {
                out.push(Found::warn(r.at, format!("when: {message} (column '{}')", col.name)));
            }
            for v in std::iter::once(&w.then).chain(&w.otherwise) {
                if !fits(col, v) {
                    out.push(Found::warn(r.at, format!("'{v}' does not fit column '{}'", col.name)));
                }
            }
        }
    }
    out
}

/// Marks what breaks `required` and `unique` (D153): an empty cell of a required column, and
/// every later record that repeats a value of a unique one.
fn check_rules(t: &mut Table) {
    for ci in 0..t.columns.len() {
        let Some(col) = t.columns.get(ci) else { continue };
        let limited = col.rules.min.is_some() || col.rules.max.is_some() || col.rules.pattern.is_some();
        if col.calc.is_some() || !(col.rules.required || col.rules.unique || limited) {
            continue;
        }
        let (rules, ty) = (col.rules.clone(), col.ty.clone());
        let (required, unique, name) = (col.rules.required, col.rules.unique, col.name.clone());
        let follows = col.rules.follows.clone();
        // A field a form shows only on a test (`if`, D174) is required only where it holds.
        let only = col.rules.only.as_deref().and_then(|test| when_test(t, test).ok());
        let asked: Vec<bool> = match &only {
            Some(e) => t.records.iter().map(|r| super::filter::eval(e, r, t, None, &[])).collect(),
            None => Vec::new(),
        };
        let mut seen: std::collections::HashSet<String> = std::collections::HashSet::new();
        for (k, r) in t.records.iter_mut().enumerate() {
            let Some(c) = r.cells.get_mut(ci) else { continue };
            let v = c.text.trim();
            if v.is_empty() {
                // A column that follows another value (D175) is never empty to its readers.
                if required && !c.followed && follows.is_none() && asked.get(k).copied().unwrap_or(true) {
                    t.found.push(Found::warn(c.at, format!("'{name}' is required")));
                }
            } else if let Some(message) = rules.breaks(&ty, v).filter(|_| limited && !c.bad) {
                // A value outside `min`, `max` or `pattern` (D179). With `warn` (D209) the
                // value stands as it is written: it is told about, not drawn as wrong.
                c.bad = !rules.warn;
                t.found.push(Found::warn(c.at, format!("{message} (column '{name}')")));
            } else if unique && !seen.insert(v.to_lowercase()) {
                c.bad = true;
                t.found.push(Found::warn(c.at, format!("'{v}' is already used (column '{name}' is unique)")));
            }
        }
    }
}

/// The items of a list cell, for display.
pub fn items(v: &str) -> Vec<&str> {
    list_items(v)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn all_lines(s: &str) -> Vec<Line> {
        lines_of(s, 0, s.len(), "")
    }

    fn read(s: &str, lines: &[Line], f: Format) -> Table {
        let mut t = super::read(s, lines, f);
        finish(&mut t);
        t
    }

    #[test]
    fn fields_match_the_csv_plugin() {
        for line in [
            "name, \"age, years\" ,note",
            "Ada,36,\"said \"\"hi\"\"\"",
            "Bob , 7,",
            "\"open, ended",
            "\"a\" b,c",
            "",
        ] {
            let ours: Vec<String> = split_fields(line, 0, ',').into_iter().map(|f| f.value).collect();
            assert_eq!(ours, crate::csv::parse_line(line, ','), "{line}");
        }
        let f = split_fields("a,  \"b\"", 10, ',');
        assert_eq!((f[0].at, f[1].at), (10, 14));
    }

    #[test]
    fn lines_strip_prefix_and_cr() {
        let s = "  a\r\n  b\n";
        let ls = lines_of(s, 0, 8, "  ");
        assert_eq!(ls, vec![Line { start: 2, end: 3 }, Line { start: 7, end: 8 }]);
    }

    #[test]
    fn records_and_json() {
        let s = "% name, n:number\nname: a\nn: x\n\nname: b\nn: 2\nname: c\n";
        let t = read(s, &all_lines(s), Format::Records);
        assert_eq!(t.records.len(), 2);
        assert_eq!(
            t.found.iter().map(|f| f.message.as_str()).collect::<Vec<_>>(),
            vec!["'x' is not a number (column 'n')", "duplicate field 'name' in record"]
        );
        let s = "[{\"a\": [1, 2]}, 3]";
        let t = read(s, &all_lines(s), Format::Json);
        assert_eq!(t.columns[0].ty, ColType::List);
        assert_eq!(t.found[0].message, "record is not an object");
        let t = read("{\"a\":1}\n{bad\n", &all_lines("{\"a\":1}\n{bad\n"), Format::Jsonl);
        assert_eq!(
            (t.records.len(), t.found[0].message.as_str()),
            (1, "invalid JSON: expected a string key")
        );
    }
}
