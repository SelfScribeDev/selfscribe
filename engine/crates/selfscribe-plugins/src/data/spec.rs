//! The words of a view (D80): a tokenizer and the option parser.

use super::filter::{self, Filter};
use super::table::Table;
use super::types::ColType;

/// A token kind.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Tok {
    Word(String),
    Quoted(String),
    Op(&'static str),
    Comma,
    LParen,
    RParen,
    Bar,
}

/// A token and its byte range in the text it came from.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Token {
    pub tok: Tok,
    pub start: usize,
    pub end: usize,
}

impl Token {
    /// The word or quoted text.
    pub fn text(&self) -> Option<&str> {
        match &self.tok {
            Tok::Word(w) | Tok::Quoted(w) => Some(w),
            _ => None,
        }
    }

    /// The word, when the token is a bare word.
    pub fn word(&self) -> Option<&str> {
        match &self.tok {
            Tok::Word(w) => Some(w),
            _ => None,
        }
    }

    /// How the token reads in a message.
    pub fn shown(&self) -> String {
        match &self.tok {
            Tok::Word(w) | Tok::Quoted(w) => w.clone(),
            Tok::Op(o) => (*o).to_string(),
            Tok::Comma => ",".into(),
            Tok::LParen => "(".into(),
            Tok::RParen => ")".into(),
            Tok::Bar => "|".into(),
        }
    }
}

/// Splits a view's text into tokens.
pub fn tokenize(s: &str) -> Vec<Token> {
    let mut out = Vec::new();
    let b = s.as_bytes();
    let mut i = 0;
    while i < b.len() {
        let Some(&c) = b.get(i) else { break };
        if c == b' ' || c == b'\t' || c == b'\r' || c == b'\n' {
            i += 1;
            continue;
        }
        let start = i;
        let one = |tok: Tok, n: usize| Token { tok, start, end: start + n };
        match c {
            b',' => {
                out.push(one(Tok::Comma, 1));
                i += 1;
            }
            b'(' => {
                out.push(one(Tok::LParen, 1));
                i += 1;
            }
            b')' => {
                out.push(one(Tok::RParen, 1));
                i += 1;
            }
            b'|' => {
                out.push(one(Tok::Bar, 1));
                i += 1;
            }
            b'!' if b.get(i + 1) == Some(&b'=') => {
                out.push(one(Tok::Op("!="), 2));
                i += 2;
            }
            b'<' | b'>' => {
                let eq = b.get(i + 1) == Some(&b'=');
                let op = match (c, eq) {
                    (b'<', true) => "<=",
                    (b'<', false) => "<",
                    (_, true) => ">=",
                    _ => ">",
                };
                out.push(one(Tok::Op(op), if eq { 2 } else { 1 }));
                i += if eq { 2 } else { 1 };
            }
            b'=' => {
                out.push(one(Tok::Op("="), 1));
                i += 1;
            }
            b'"' => {
                let mut text = String::new();
                let mut j = i + 1;
                let rest = s.get(j..).unwrap_or("");
                let mut chars = rest.char_indices();
                let mut closed = false;
                while let Some((k, ch)) = chars.next() {
                    match ch {
                        '"' => {
                            j = i + 1 + k + 1;
                            closed = true;
                            break;
                        }
                        '\\' => match chars.clone().next() {
                            Some((_, n @ ('"' | '\\'))) => {
                                chars.next();
                                text.push(n);
                            }
                            _ => text.push('\\'),
                        },
                        _ => text.push(ch),
                    }
                }
                if !closed {
                    j = b.len();
                }
                out.push(Token { tok: Tok::Quoted(text), start, end: j });
                i = j;
            }
            _ => {
                let mut j = i;
                while let Some(&d) = b.get(j) {
                    let stop = matches!(
                        d,
                        b' ' | b'\t' | b'\r' | b'\n' | b',' | b'(' | b')' | b'|' | b'"' | b'=' | b'<' | b'>'
                    ) || (d == b'!' && b.get(j + 1) == Some(&b'='));
                    if stop {
                        break;
                    }
                    j += 1;
                }
                out.push(Token { tok: Tok::Word(s.get(i..j).unwrap_or("").to_string()), start, end: j });
                i = j;
            }
        }
    }
    out
}

/// The option words of D80.
pub const OPTIONS: &[&str] = &[
    "as", "by", "to", "group", "sort", "columns", "page", "search", "filter", "title", "count", "sum", "avg",
    "min", "max", "plain", "find", "readonly", "locked", "unlocked", "views", "layout", "editors", "linked",
    "limit", "tone", "link", "when", "button",
];

/// True when `t` is a bare option word.
pub fn is_option(t: &Token) -> bool {
    t.word().is_some_and(|w| OPTIONS.contains(&w))
}

/// A view kind (D80).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Kind {
    Table,
    Cards,
    Board,
    List,
    Calendar,
    /// Bars from a start date to an end date on a time axis (D104).
    Gantt,
    Form,
    /// Totals per category drawn as a chart (D134).
    Chart,
    /// The view's totals as tiles: a large figure each, and a share for a yes/no column (D186).
    Stats,
    /// A square per day, darker the more that day holds (D186).
    Heat,
    /// Records as pins on a map, from latitude and longitude columns; `by` colours them (D219).
    Map,
    /// Records as the steps of a diagram, joined by their `after` column; `by` colours them,
    /// `group` puts them in lanes (D222).
    Flow,
    Hidden,
}

impl Kind {
    pub fn name(self) -> &'static str {
        match self {
            Kind::Table => "table",
            Kind::Cards => "cards",
            Kind::Board => "board",
            Kind::List => "list",
            Kind::Calendar => "calendar",
            Kind::Gantt => "gantt",
            Kind::Form => "form",
            Kind::Chart => "chart",
            Kind::Stats => "stats",
            Kind::Heat => "heat",
            Kind::Map => "map",
            Kind::Flow => "flow",
            Kind::Hidden => "hidden",
        }
    }

    fn parse(w: &str) -> Option<Kind> {
        match w {
            "table" => Some(Kind::Table),
            "cards" | "gallery" => Some(Kind::Cards),
            "board" => Some(Kind::Board),
            "list" => Some(Kind::List),
            "calendar" => Some(Kind::Calendar),
            "gantt" | "timeline" => Some(Kind::Gantt),
            "form" => Some(Kind::Form),
            "chart" => Some(Kind::Chart),
            "stats" | "tiles" => Some(Kind::Stats),
            "heat" | "heatmap" => Some(Kind::Heat),
            "map" => Some(Kind::Map),
            "flow" | "diagram" => Some(Kind::Flow),
            "hidden" => Some(Kind::Hidden),
            _ => None,
        }
    }
}

/// How a chart view draws its values (D134): `as chart TYPE`, bars by default.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum ChartType {
    #[default]
    Bar,
    Hbar,
    Line,
    Area,
    Pie,
    Donut,
}

impl ChartType {
    pub fn name(self) -> &'static str {
        match self {
            ChartType::Bar => "bar",
            ChartType::Hbar => "hbar",
            ChartType::Line => "line",
            ChartType::Area => "area",
            ChartType::Pie => "pie",
            ChartType::Donut => "donut",
        }
    }

    pub fn parse(w: &str) -> Option<ChartType> {
        match w {
            "bar" => Some(ChartType::Bar),
            "hbar" => Some(ChartType::Hbar),
            "line" => Some(ChartType::Line),
            "area" => Some(ChartType::Area),
            "pie" => Some(ChartType::Pie),
            "donut" => Some(ChartType::Donut),
            _ => None,
        }
    }
}

/// How a chart groups a date column (D134): `by due month`, or `by month` for the first date
/// column.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Period {
    Day,
    Week,
    Month,
    Quarter,
    Year,
}

impl Period {
    pub fn name(self) -> &'static str {
        match self {
            Period::Day => "day",
            Period::Week => "week",
            Period::Month => "month",
            Period::Quarter => "quarter",
            Period::Year => "year",
        }
    }

    pub fn parse(w: &str) -> Option<Period> {
        match w {
            "day" => Some(Period::Day),
            "week" => Some(Period::Week),
            "month" => Some(Period::Month),
            "quarter" => Some(Period::Quarter),
            "year" => Some(Period::Year),
            _ => None,
        }
    }
}

/// A total (D80).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Agg {
    Count,
    Sum,
    Avg,
    Min,
    Max,
}

impl Agg {
    pub fn name(self) -> &'static str {
        match self {
            Agg::Count => "count",
            Agg::Sum => "sum",
            Agg::Avg => "avg",
            Agg::Min => "min",
            Agg::Max => "max",
        }
    }
}

/// One line of a form (D170): the fields side by side on it, under a group's heading.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct FormLine {
    pub group: Option<String>,
    pub cols: Vec<usize>,
    /// A name alone on a line that is no column (D172): another table's records, shown as
    /// lines of the form. With where it was written; the caller finds the table.
    pub records: Option<(String, usize)>,
    /// The test its group is shown on (D210): `"Tax (if kind = firm)": vat | reg`.
    pub only: Option<String>,
}

/// A group's heading and the test written after it in brackets (D210): `Tax (if kind = firm)`.
fn group_test(heading: &str) -> (String, Option<String>) {
    let h = heading.trim();
    if let Some(at) = h.rfind("(if ").filter(|_| h.ends_with(')')) {
        let test = h.get(at + 4..h.len() - 1).unwrap_or("").trim();
        if !test.is_empty() {
            return (h.get(..at).unwrap_or("").trim().to_string(), Some(test.to_string()));
        }
    }
    (h.to_string(), None)
}

/// Another table's records shown inside a form (D172): the ones whose `via` column names
/// this record's `key` column. Filled in by the caller, which can read other tables.
#[derive(Clone, Debug)]
pub struct FormRecords {
    pub name: String,
    pub table: Table,
    pub file: Option<String>,
    pub format: super::table::Format,
    pub body: selfscribe_core::Span,
    /// The column of `table` that picks from this one.
    pub via: usize,
    /// The column of this table it picks.
    pub key: usize,
    pub readonly: bool,
}

/// A parsed view (D80), columns resolved to indices.
#[derive(Clone, Debug, Default)]
pub struct Spec {
    pub kind: Option<Kind>,
    /// The token of the kind word (for the board and calendar warnings).
    pub kind_at: usize,
    pub by: Option<usize>,
    pub by_at: usize,
    /// The end of a range: `to COLUMN` (D104).
    pub to: Option<usize>,
    pub to_at: usize,
    pub group: Option<usize>,
    pub sort: Vec<(usize, bool)>,
    pub filter: Option<Filter>,
    pub columns: Option<Vec<usize>>,
    pub page: Option<usize>,
    pub search: Option<String>,
    pub title: Option<String>,
    pub totals: Vec<(Agg, Option<usize>)>,
    /// `plain`: the view as part of a finished page (an invoice's lines): no bar of views,
    /// search and buttons, and totals without their words.
    pub plain: bool,
    /// `find`: a plain view keeps a box to search it, and its tags to pick from (D198).
    pub find: bool,
    /// `as chart TYPE` (D134): absent means bars.
    pub chart: Option<ChartType>,
    /// `by COLUMN PERIOD` (D134): how a chart groups a date column.
    pub period: Option<Period>,
    /// `readonly` (D154): the view shows the records and changes none.
    pub readonly: bool,
    /// `locked` (D154): the view's line is never rewritten from the view (no Save view);
    /// `unlocked`: what is changed in the view (its kind, sort, filter, search) is written
    /// into its line at once. Neither: Save view writes it when asked.
    pub locked: Option<bool>,
    /// `views KIND, KIND` (D154): the kinds the view offers, in order; `views none` offers
    /// no other. Without `as`, the first is the one drawn.
    pub views: Option<Vec<Kind>>,
    /// `layout Client: name | email, notes` (D170): a form's lines, in order.
    pub layout: Option<Vec<FormLine>>,
    /// `editors ana, tom` (D178): the people who change records here; for anyone else the
    /// view shows them and changes none.
    pub editors: Option<Vec<String>>,
    /// `as form sections` or `as form steps` (D174): how a form's groups are gone through.
    pub flow: Option<&'static str>,
    /// `linked card`, `linked line` or `linked none` (D213): how a form shows the record a
    /// picked value names. Left out: a line.
    pub linked: Option<&'static str>,
    /// `limit 3` or `limit doing 3, review 2` (D249): how many cards a board's column should
    /// hold; a value of `None` is every column's.
    pub limits: Vec<(Option<String>, usize)>,
    /// `tone COLUMN` (D249): the column whose value colours a board's cards.
    pub tone: Option<usize>,
    /// `link NAME` (D250): the column a flow's arrows come from, or the table of links (kept
    /// as written; the client finds that table on the page).
    pub link: Option<String>,
    pub link_at: usize,
    /// `as flow down` or `as flow across` (D250).
    pub direction: Option<&'static str>,
    /// `when TEST -> LOOK` (D259), as written, one per `when`: rules that colour, bold, fade or
    /// mark records. The client reads them (with the filter language) and says why when it cannot.
    pub when: Vec<String>,
    /// `button Watered runs watered` (D267), one per `button`: a label and the name of the
    /// action it runs. The client draws them on each record; a static page leaves them out.
    pub buttons: Vec<(String, String)>,
    /// The tables the layout's lines of records are (D172).
    pub related: Vec<FormRecords>,
    /// The tables a column's `on TEST add TABLE` starts a record in (D176), without records.
    pub starts: Vec<FormRecords>,
}

impl Spec {
    /// Takes what a source says for all its views (D154), where this view does not say itself.
    pub fn inherit(&mut self, source: &Spec) {
        self.readonly |= source.readonly;
        if self.locked.is_none() {
            self.locked = source.locked;
        }
        if self.editors.is_none() {
            self.editors.clone_from(&source.editors);
        }
        if self.views.is_none() {
            self.views.clone_from(&source.views);
            if self.kind.is_none() {
                self.kind = self.views.as_ref().and_then(|v| v.first().copied());
            }
        }
    }
}

/// A problem at a byte offset of the view's text.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Problem {
    pub at: usize,
    pub message: String,
}

struct Parser<'a> {
    toks: &'a [Token],
    i: usize,
    table: &'a Table,
    text: &'a str,
    problems: Vec<Problem>,
    seen: Vec<&'static str>,
}

/// Parses the options in `toks` (the source already taken off) against `table`.
pub fn parse(toks: &[Token], text: &str, table: &Table) -> (Spec, Vec<Problem>) {
    let mut p = Parser { toks, i: 0, table, text, problems: Vec::new(), seen: Vec::new() };
    let mut spec = Spec::default();
    while let Some(t) = p.toks.get(p.i) {
        if t.tok == Tok::Comma {
            p.i += 1;
            continue;
        }
        let Some(word) = t.word().and_then(|w| OPTIONS.iter().find(|o| **o == w)) else {
            p.problem(t.start, format!("unexpected '{}'", t.shown()));
            p.i += 1;
            continue;
        };
        let at = t.start;
        p.i += 1;
        // A view may have many rules (D259) and buttons (D267): `when` and `button` are the
        // words written more than once.
        if p.seen.contains(word) && *word != "when" && *word != "button" {
            p.problem(at, format!("repeated option '{word}'"));
        } else {
            p.seen.push(word);
        }
        p.option(word, at, &mut spec);
    }
    // Without `as`, the first kind offered is the one drawn (D154).
    if spec.kind.is_none() {
        spec.kind = spec.views.as_ref().and_then(|v| v.first().copied());
    }
    (spec, p.problems)
}

impl Parser<'_> {
    fn problem(&mut self, at: usize, message: String) {
        self.problems.push(Problem { at, message });
    }

    fn peek(&self) -> Option<&Token> {
        self.toks.get(self.i)
    }

    /// True when `t` is an option word that is not also a column's name: where a column can
    /// stand, a column called `title` is the column (D80).
    fn ends(&self, t: &Token) -> bool {
        is_option(t) && !t.word().is_some_and(|w| self.table.columns.iter().any(|c| c.name == w))
    }

    /// The next token as a column reference, if it is one (a word that is not an option
    /// word, or quoted text).
    fn column_token(&mut self) -> Option<Token> {
        let t = self.peek()?;
        let ok = matches!(t.tok, Tok::Quoted(_)) || (t.word().is_some() && !self.ends(t));
        if ok {
            let t = t.clone();
            self.i += 1;
            Some(t)
        } else {
            None
        }
    }

    /// True when the next token is a period word that is not a column's name (`by month`, D134).
    fn period_alone(&self) -> bool {
        self.peek()
            .and_then(Token::word)
            .is_some_and(|w| Period::parse(w).is_some() && self.table.column(w).is_none())
    }

    /// A column: resolved, or a warning (`None`).
    fn column(&mut self, option: &str, at: usize) -> Option<Option<usize>> {
        let Some(t) = self.column_token() else {
            self.problem(at, format!("'{option}' needs a column"));
            return None;
        };
        let name = t.text().unwrap_or("");
        match self.table.column(name) {
            Some(c) => Some(Some(c)),
            None => {
                self.problem(t.start, format!("unknown column '{name}'"));
                Some(None)
            }
        }
    }

    /// After a list item: a comma followed by something that is not an option word.
    fn list_continues(&mut self) -> bool {
        let comma = self.peek().is_some_and(|t| t.tok == Tok::Comma);
        let next_ok = self.toks.get(self.i + 1).is_some_and(|t| !self.ends(t) && t.text().is_some());
        if comma && next_ok {
            self.i += 1;
            true
        } else {
            false
        }
    }

    /// A group's heading in a layout (D170): `Client:` or `"Billing address":`.
    fn heading(&mut self) -> Option<String> {
        let t = self.peek()?;
        match &t.tok {
            Tok::Word(w) if w.len() > 1 && w.ends_with(':') => {
                let h = w.strip_suffix(':').unwrap_or(w).to_string();
                self.i += 1;
                Some(h)
            }
            Tok::Quoted(q) if self.toks.get(self.i + 1).and_then(Token::word) == Some(":") => {
                let h = q.clone();
                self.i += 2;
                Some(h)
            }
            _ => None,
        }
    }

    fn columns_list(&mut self, option: &str, at: usize) -> Vec<(usize, usize)> {
        let mut out = Vec::new();
        loop {
            let start = self.peek().map_or(at, |t| t.start);
            match self.column(option, at) {
                None => break,
                Some(Some(c)) => out.push((c, start)),
                Some(None) => {}
            }
            if !self.list_continues() {
                break;
            }
        }
        out
    }

    /// `limit 3`, `limit doing 3, review 2`, `limit 5, "in review" 2` (D249): a number alone is
    /// every column's limit, a value before a number is that column's.
    fn limits(&mut self, at: usize, spec: &mut Spec) {
        spec.limits.clear();
        loop {
            let number = |t: Option<&Token>| {
                t.and_then(Token::word).and_then(|w| w.parse::<usize>().ok()).filter(|n| *n >= 1)
            };
            if let Some(n) = number(self.peek()) {
                self.i += 1;
                spec.limits.push((None, n));
            } else if let Some(t) = self.peek().filter(|t| t.text().is_some() && !self.ends(t)).cloned() {
                self.i += 1;
                match number(self.peek()) {
                    Some(n) => {
                        self.i += 1;
                        spec.limits.push((t.text().map(str::to_string), n));
                    }
                    None => {
                        let shown = t.shown();
                        self.problem(t.start, format!("'limit {shown}' needs a number after it"));
                    }
                }
            } else {
                self.problem(at, "'limit' needs a number, or a column's value and a number".into());
                break;
            }
            if !self.list_continues() {
                break;
            }
        }
    }

    /// `when due < today and status is not done -> red mark` (D259): the rule's text as written,
    /// up to the next option word that is not a column's name. Only its shape is checked here
    /// (a test, `->`, and something after it); the client reads the rest.
    fn when_rule(&mut self, at: usize, spec: &mut Spec) {
        let from = self.i;
        while let Some(t) = self.peek() {
            if self.ends(t) {
                break;
            }
            self.i += 1;
        }
        let mut toks = self.toks.get(from..self.i).unwrap_or(&[]);
        // `when A -> red, when B -> bold`: the comma before the next rule is not part of this one.
        while let Some((last, rest)) = toks.split_last() {
            if last.tok != Tok::Comma {
                break;
            }
            toks = rest;
        }
        let (Some(first), Some(last)) = (toks.first(), toks.last()) else {
            self.problem(at, "'when' needs a rule: when TEST -> red".into());
            return;
        };
        let text = self.text.get(first.start..last.end).unwrap_or("").trim().to_string();
        match text.split_once("->") {
            Some((test, look)) if !test.trim().is_empty() && !look.trim().is_empty() => spec.when.push(text),
            _ => self.problem(
                first.start,
                format!("'when {text}' needs a test, ->, and what it does: when total > 1000 -> red"),
            ),
        }
    }

    /// `button Watered runs watered`, `button "Mark as done" runs done` (D267): the label is
    /// the words before `runs` (quote it when it holds an option word), the action's name the
    /// word after it. Nothing is checked against the folder here: the app finds the action.
    fn button(&mut self, at: usize, spec: &mut Spec) {
        // The tokens outlive `self`'s borrow, so the label's words can be kept while it moves on.
        let toks = self.toks;
        let mut label: Vec<&str> = Vec::new();
        while let Some(t) = toks.get(self.i) {
            if t.word() == Some("runs") || self.ends(t) {
                break;
            }
            let Some(text) = t.text() else { break };
            label.push(text);
            self.i += 1;
        }
        let label = label.join(" ");
        let runs = self.peek().is_some_and(|t| t.word() == Some("runs"));
        if runs {
            self.i += 1;
        }
        let action = if runs { self.column_token() } else { None };
        match action.as_ref().and_then(Token::text) {
            Some(name) if !label.trim().is_empty() && !name.trim().is_empty() => {
                spec.buttons.push((label.trim().to_string(), name.trim().to_string()));
            }
            _ => self.problem(
                at,
                "'button' needs a label, 'runs' and an action: button Watered runs watered".into(),
            ),
        }
    }

    fn text_arg(&mut self, option: &str, at: usize) -> Option<String> {
        if let Some(t) = self.column_token() {
            return t.text().map(str::to_string);
        }
        self.problem(at, format!("'{option}' needs text"));
        None
    }

    fn option(&mut self, word: &'static str, at: usize, spec: &mut Spec) {
        match word {
            "as" => match self.peek().filter(|t| t.word().is_some() && !is_option(t)).cloned() {
                None => self.problem(at, "'as' needs a view kind".into()),
                Some(t) => {
                    self.i += 1;
                    let w = t.word().unwrap_or("");
                    spec.kind_at = t.start;
                    match Kind::parse(w) {
                        Some(k) => spec.kind = Some(k),
                        None => {
                            self.problem(t.start, format!("unknown view kind '{w}'"));
                            spec.kind = Some(Kind::Table);
                        }
                    }
                    // `as form steps` (D174): how the form's groups are gone through.
                    if spec.kind == Some(Kind::Form) {
                        let flow = self
                            .peek()
                            .and_then(Token::word)
                            .and_then(|w| ["sections", "steps"].into_iter().find(|f| *f == w));
                        if flow.is_some() {
                            self.i += 1;
                            spec.flow = flow;
                        }
                    }
                    // `as flow down` (D250): which way the arrows run.
                    if spec.kind == Some(Kind::Flow) {
                        let way = self
                            .peek()
                            .and_then(Token::word)
                            .and_then(|w| ["down", "across"].into_iter().find(|f| *f == w));
                        if way.is_some() {
                            self.i += 1;
                            spec.direction = way;
                        }
                    }
                    // `as chart line` (D134): the chart's type is the next bare word.
                    if spec.kind == Some(Kind::Chart) {
                        if let Some(t) = self.peek().filter(|t| t.word().is_some() && !is_option(t)).cloned()
                        {
                            self.i += 1;
                            let w = t.word().unwrap_or("");
                            match ChartType::parse(w) {
                                Some(c) => spec.chart = Some(c),
                                None => self.problem(t.start, format!("unknown chart type '{w}'")),
                            }
                        }
                    }
                }
            },
            "by" if self.period_alone() => {
                // `by month` (D134): the first date column, grouped by month.
                let t = self.peek().cloned();
                self.i += 1;
                let start = t.as_ref().map_or(at, |t| t.start);
                spec.period = t.as_ref().and_then(Token::word).and_then(Period::parse);
                spec.by_at = start;
                spec.by = self.table.columns.iter().position(|c| c.ty == ColType::Date);
                if spec.by.is_none() {
                    let w = t.as_ref().and_then(Token::word).unwrap_or("");
                    self.problem(start, format!("'by {w}' needs a date column"));
                }
            }
            "by" | "to" | "group" => {
                let start = self.peek().map_or(at, |t| t.start);
                if let Some(c) = self.column(word, at) {
                    match word {
                        "by" => {
                            spec.by = c;
                            spec.by_at = start;
                            // `by due month` (D134): a period after the column.
                            if let Some(p) = self.peek().and_then(Token::word).and_then(Period::parse) {
                                spec.period = Some(p);
                                self.i += 1;
                            }
                        }
                        "to" => {
                            spec.to = c;
                            spec.to_at = start;
                        }
                        _ => spec.group = c,
                    }
                }
            }
            "sort" => {
                spec.sort.clear();
                while let Some(c) = self.column("sort", at) {
                    let mut desc = false;
                    if let Some(w) = self.peek().and_then(Token::word) {
                        if w == "asc" || w == "desc" {
                            desc = w == "desc";
                            self.i += 1;
                        }
                    }
                    if let Some(c) = c {
                        spec.sort.push((c, desc));
                    }
                    if !self.list_continues() {
                        break;
                    }
                }
            }
            "columns" => {
                let cols = self.columns_list("columns", at);
                spec.columns = Some(cols.into_iter().map(|(c, _)| c).collect());
            }
            "page" => {
                let next = self.peek().filter(|t| t.word().is_some() && !is_option(t)).cloned();
                let n = next
                    .as_ref()
                    .and_then(|t| t.word())
                    .and_then(|w| w.parse::<usize>().ok())
                    .filter(|n| *n >= 1);
                if next.is_some() {
                    self.i += 1;
                }
                match n {
                    Some(n) => spec.page = Some(n),
                    None => {
                        spec.page = None;
                        self.problem(next.map_or(at, |t| t.start), "'page' needs a number".into());
                    }
                }
            }
            "search" => spec.search = self.text_arg("search", at),
            "title" => spec.title = self.text_arg("title", at),
            "filter" => {
                let from = self.i;
                let mut depth = 0i32;
                while let Some(t) = self.peek() {
                    match t.tok {
                        Tok::LParen => depth += 1,
                        Tok::RParen => depth -= 1,
                        _ => {}
                    }
                    if depth <= 0 && self.ends(t) {
                        break;
                    }
                    self.i += 1;
                }
                let toks = self.toks.get(from..self.i).unwrap_or(&[]);
                if toks.is_empty() {
                    self.problem(at, "'filter' needs text".into());
                    spec.filter = None;
                } else {
                    match filter::parse(toks, self.text, self.table) {
                        Ok(f) => spec.filter = Some(f),
                        Err(p) => {
                            spec.filter = None;
                            self.problem(p.at, format!("filter: {}", p.message));
                        }
                    }
                }
            }
            "layout" => {
                let mut lines: Vec<FormLine> = Vec::new();
                let mut used: Vec<usize> = Vec::new();
                let mut group: Option<String> = None;
                let mut only: Option<String> = None;
                loop {
                    if let Some(h) = self.heading() {
                        let (name, test) = group_test(&h);
                        // A test that cannot be read is said, and the group is always shown.
                        only = match test {
                            Some(test) => match super::table::when_test(self.table, &test) {
                                Ok(_) => Some(test),
                                Err(e) => {
                                    self.problem(
                                        at,
                                        format!("the group '{name}' has a test that cannot be read: {e}"),
                                    );
                                    None
                                }
                            },
                            None => None,
                        };
                        group = Some(name).filter(|h| !h.is_empty());
                    }
                    // A name alone on its line that is no column: another table's records (D172).
                    if let Some(t) = self.peek().cloned() {
                        let alone =
                            self.toks.get(self.i + 1).map_or(true, |n| n.tok == Tok::Comma || self.ends(n));
                        let other =
                            t.text().filter(|n| alone && !self.ends(&t) && self.table.column(n).is_none());
                        if let Some(name) = other {
                            self.i += 1;
                            lines.push(FormLine {
                                group: group.clone(),
                                cols: Vec::new(),
                                records: Some((name.to_string(), t.start)),
                                only: only.clone(),
                            });
                            if !self.list_continues() {
                                break;
                            }
                            continue;
                        }
                    }
                    let mut cols = Vec::new();
                    loop {
                        let start = self.peek().map_or(at, |t| t.start);
                        match self.column("layout", at) {
                            None => break,
                            Some(None) => {}
                            Some(Some(c)) if used.contains(&c) => {
                                let name =
                                    self.table.columns.get(c).map_or("", |col| col.name.as_str()).to_string();
                                self.problem(start, format!("'{name}' is in the layout twice"));
                            }
                            Some(Some(c)) => {
                                used.push(c);
                                cols.push(c);
                            }
                        }
                        if self.peek().is_some_and(|t| t.tok == Tok::Bar) {
                            self.i += 1;
                        } else {
                            break;
                        }
                    }
                    if !cols.is_empty() {
                        lines.push(FormLine {
                            group: group.clone(),
                            cols,
                            records: None,
                            only: only.clone(),
                        });
                    }
                    if !self.list_continues() {
                        break;
                    }
                }
                spec.layout = Some(lines).filter(|l| !l.is_empty());
            }
            "linked" => {
                let how = self
                    .peek()
                    .and_then(Token::word)
                    .and_then(|w| ["card", "line", "none"].into_iter().find(|f| *f == w));
                match how {
                    Some(_) => {
                        self.i += 1;
                        spec.linked = how;
                    }
                    None => self.problem(at, "'linked' is followed by card, line or none".to_string()),
                }
            }
            "limit" => self.limits(at, spec),
            "tone" => {
                if let Some(c) = self.column("tone", at) {
                    spec.tone = c;
                }
            }
            "link" => {
                spec.link_at = self.peek().map_or(at, |t| t.start);
                spec.link = self.text_arg("link", at);
            }
            "when" => self.when_rule(at, spec),
            "button" => self.button(at, spec),
            "plain" => spec.plain = true,
            "find" => spec.find = true,
            "readonly" => spec.readonly = true,
            "locked" => spec.locked = Some(true),
            "unlocked" => spec.locked = Some(false),
            "editors" => {
                let mut names: Vec<String> = Vec::new();
                while let Some(t) = self.peek().filter(|t| t.text().is_some() && !is_option(t)).cloned() {
                    self.i += 1;
                    names.push(t.text().unwrap_or("").to_string());
                    if self.peek().is_some_and(|t| t.tok == Tok::Comma) {
                        self.i += 1;
                    }
                }
                if names.is_empty() {
                    self.problem(at, "'editors' needs names".into());
                } else {
                    spec.editors = Some(names);
                }
            }
            "views" => {
                let mut kinds: Vec<Kind> = Vec::new();
                let mut any = false;
                while let Some(t) = self.peek().filter(|t| t.word().is_some() && !is_option(t)).cloned() {
                    self.i += 1;
                    any = true;
                    let w = t.word().unwrap_or("");
                    match Kind::parse(w).filter(|k| *k != Kind::Hidden) {
                        Some(k) if !kinds.contains(&k) => kinds.push(k),
                        Some(_) => {}
                        None if w == "none" => {}
                        None => self.problem(t.start, format!("unknown view kind '{w}'")),
                    }
                    if self.peek().is_some_and(|t| t.tok == Tok::Comma) {
                        self.i += 1;
                    }
                }
                if any {
                    spec.views = Some(kinds);
                } else {
                    self.problem(at, "'views' needs view kinds, or 'none'".into());
                }
            }
            "count" => {
                spec.totals.retain(|(a, _)| *a != Agg::Count);
                spec.totals.push((Agg::Count, None));
            }
            _ => {
                let agg = match word {
                    "sum" => Agg::Sum,
                    "avg" => Agg::Avg,
                    "min" => Agg::Min,
                    _ => Agg::Max,
                };
                spec.totals.retain(|(a, _)| *a != agg);
                for (c, start) in self.columns_list(word, at) {
                    let ty = self.table.columns.get(c).map(|col| &col.ty);
                    let name = self.table.columns.get(c).map_or("", |col| col.name.as_str()).to_string();
                    let ok = match agg {
                        Agg::Sum | Agg::Avg => matches!(ty, Some(ColType::Number | ColType::Rating(_))),
                        _ => matches!(ty, Some(ColType::Number | ColType::Date | ColType::Rating(_))),
                    };
                    if ok {
                        spec.totals.push((agg, Some(c)));
                    } else if matches!(agg, Agg::Sum | Agg::Avg) {
                        self.problem(start, format!("'{name}' is not a number column"));
                    } else {
                        self.problem(start, format!("'{name}' is not a number or date column"));
                    }
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tokens() {
        let t = tokenize("a!=b, \"x \\\" y\"(c<=d)|e >f");
        let shown: Vec<String> = t.iter().map(Token::shown).collect();
        assert_eq!(shown, vec!["a", "!=", "b", ",", "x \" y", "(", "c", "<=", "d", ")", "|", "e", ">", "f"]);
        assert_eq!((t[4].start, t[4].end), (6, 14));
        let t = tokenize("today+7 2026-10-01 \"open");
        assert_eq!(t.iter().map(Token::shown).collect::<Vec<_>>(), vec!["today+7", "2026-10-01", "open"]);
    }
}
