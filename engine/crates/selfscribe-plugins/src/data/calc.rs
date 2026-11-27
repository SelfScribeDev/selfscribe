//! Calculated columns (D120, D139): `NAME[:TYPE] = EXPRESSION` in a header. A closed language
//! like the filter's (D81): numbers, amounts (`3w`, `10wd`), dates, `today`, text in single
//! quotes, the record's columns and lookups through a `choice(from …)` column, with `+ - * /`,
//! comparisons, `and`, `or`, `not`, parentheses, a fixed set of functions (`if`, `round`,
//! `min`, `max`, `abs`, `concat`, `join`, `days`, `today()`) and totals over the rows of
//! another table that point here (`sum(jobs.total)`, `avg(…)`, `count(jobs)`). Parsed into a
//! tree and evaluated per record; nothing is run. The client has the same rules (`calc.ts`).

use super::dates::{parse_amount, shift, Amount, Unit};
use super::filter::civil_from_days;
use super::table::{Found, Table};
use super::types::{parse_bool, ColType, DateVal, Dec};

/// Where a calculated column's expression is written.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Calc {
    /// The expression, as written (after `=`, trimmed).
    pub text: String,
    /// Where it starts.
    pub at: usize,
    /// Written in the document (a `from` block's header) rather than in the text read.
    pub doc: bool,
}

/// Splits `NAME[:TYPE] = EXPRESSION` at its first `=` outside parentheses and quotes: the
/// head, the expression and the expression's offset in `field`.
pub fn split(field: &str) -> Option<(&str, &str, usize)> {
    let mut depth = 0i32;
    let mut quoted = false;
    for (i, ch) in field.char_indices() {
        match ch {
            '"' => quoted = !quoted,
            '(' if !quoted => depth += 1,
            ')' if !quoted => depth -= 1,
            '=' if !quoted && depth == 0 => {
                let head = field.get(..i)?;
                let rest = field.get(i + 1..)?;
                if head.trim().is_empty() {
                    return None;
                }
                let lead = rest.len() - rest.trim_start().len();
                return Some((head, rest.trim(), i + 1 + lead));
            }
            _ => {}
        }
    }
    None
}

/// Where rules written after a calculated column's expression start (D270): in `points = a + b
/// hidden` the sum is `a + b` and the rule is `hidden`. A rule word starts them where it stands
/// outside brackets and quotes, right after a value: an expression never has two values side by
/// side, so a column of that name cannot be meant there. `None` when no rule follows, or when
/// the text does not read (the expression's parser says why). The client has the same reading
/// (`calc.ts`, `calcRulesAt`), and both are checked against `vectors.json`.
pub fn rules_at(expr: &str) -> Option<usize> {
    let b = expr.as_bytes();
    let (mut i, mut depth, mut after_value) = (0usize, 0i32, false);
    while let Some(&c) = b.get(i) {
        if c.is_ascii_whitespace() {
            i += 1;
        } else if c == b'\'' {
            // Text in single quotes; two quotes stand for one ('it''s').
            let mut j = i + 1;
            loop {
                match b.get(j) {
                    None => return None,
                    Some(b'\'') if b.get(j + 1) == Some(&b'\'') => j += 2,
                    Some(b'\'') => break,
                    Some(_) => j += 1,
                }
            }
            i = j + 1;
            after_value = true;
        } else if c == b'"' {
            i += 2 + expr.get(i + 1..)?.find('"')?;
            after_value = true;
        } else if c.is_ascii_alphabetic() || c == b'_' {
            let start = i;
            while b.get(i).is_some_and(|d| d.is_ascii_alphanumeric() || *d == b'_') {
                i += 1;
            }
            let word = expr.get(start..i).unwrap_or("");
            if depth == 0 && after_value && super::types::RULE_WORDS.contains(&word) {
                return Some(start);
            }
            // `and`, `or` and `not` join values; any other name is one (a column, `today`).
            after_value = !matches!(word, "and" | "or" | "not");
        } else if c.is_ascii_digit() {
            // A number or an amount (`3w`, `10wd`), as the lexer reads them.
            while b.get(i).is_some_and(|d| d.is_ascii_alphanumeric() || *d == b'.') {
                i += 1;
            }
            after_value = true;
        } else {
            match c {
                b'(' => depth += 1,
                b')' => depth -= 1,
                _ => {}
            }
            after_value = c == b')';
            i += 1;
        }
    }
    None
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Op {
    Add,
    Sub,
    Mul,
    Div,
}

impl Op {
    fn verb(self) -> &'static str {
        match self {
            Op::Add => "add",
            Op::Sub => "subtract",
            Op::Mul => "multiply",
            Op::Div => "divide",
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Cmp {
    Eq,
    Ne,
    Lt,
    Le,
    Gt,
    Ge,
}

/// The functions (D139).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Func {
    If,
    Round,
    Min,
    Max,
    Abs,
    Concat,
    Join,
    Days,
    Today,
}

impl Func {
    fn of(name: &str) -> Option<Func> {
        Some(match name {
            "if" => Func::If,
            "round" => Func::Round,
            "min" => Func::Min,
            "max" => Func::Max,
            "abs" => Func::Abs,
            "concat" => Func::Concat,
            "join" => Func::Join,
            "days" => Func::Days,
            "today" => Func::Today,
            _ => return None,
        })
    }
    fn name(self) -> &'static str {
        match self {
            Func::If => "if",
            Func::Round => "round",
            Func::Min => "min",
            Func::Max => "max",
            Func::Abs => "abs",
            Func::Concat => "concat",
            Func::Join => "join",
            Func::Days => "days",
            Func::Today => "today",
        }
    }
    /// How many values it takes, and the words for it.
    fn arity(self) -> (usize, usize, &'static str) {
        match self {
            Func::If => (2, 3, "2 or 3 values"),
            Func::Round => (1, 2, "1 or 2 values"),
            Func::Min | Func::Max | Func::Concat => (1, usize::MAX, "at least 1 value"),
            Func::Join => (2, usize::MAX, "at least 2 values"),
            Func::Abs => (1, 1, "1 value"),
            Func::Days => (2, 2, "2 values"),
            Func::Today => (0, 0, "no values"),
        }
    }
}

/// A total over the rows of another table.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Agg {
    Sum,
    Avg,
    Count,
}

#[derive(Clone, Debug, PartialEq, Eq)]
enum Ex {
    Num(Dec),
    Amount(Amount),
    Today,
    Date(i64),
    Text(String),
    Col(usize),
    Look(usize, String),
    /// `sum(TABLE.COLUMN)`, `count(TABLE)`.
    Total(Agg, String, Option<String>),
    Neg(Box<Ex>),
    Not(Box<Ex>),
    /// `and` (true) or `or` (false).
    Logic(bool, Box<Ex>, Box<Ex>),
    Compare(Cmp, Box<Ex>, Box<Ex>),
    Call(Func, Vec<Ex>),
    Bin(Op, Box<Ex>, Box<Ex>),
}

/// The kind of value an expression gives.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Ty {
    Num,
    Date,
    Amount,
    Text,
    Bool,
}

impl Ty {
    fn name(self) -> &'static str {
        match self {
            Ty::Num => "number",
            Ty::Date => "date",
            Ty::Amount => "amount",
            Ty::Text => "text",
            Ty::Bool => "yes/no",
        }
    }
    fn of(ty: &ColType) -> Ty {
        match ty {
            ColType::Number | ColType::Rating(_) => Ty::Num,
            ColType::Date => Ty::Date,
            ColType::Bool | ColType::Toggle => Ty::Bool,
            _ => Ty::Text,
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
enum Tk {
    Num(String),
    Date(i64),
    Name(String),
    Quoted(String),
    Text(String),
    Sym(&'static str),
}

fn sym_of(c: u8) -> Option<&'static str> {
    Some(match c {
        b'+' => "+",
        b'-' => "-",
        b'*' => "*",
        b'/' => "/",
        b'(' => "(",
        b')' => ")",
        b'.' => ".",
        b',' => ",",
        b';' => ";",
        b'=' => "=",
        b'<' => "<",
        b'>' => ">",
        _ => return None,
    })
}

fn lex(s: &str) -> Result<Vec<(Tk, usize)>, (usize, String)> {
    let mut out = Vec::new();
    let mut i = 0;
    let byte = |i: usize| s.as_bytes().get(i).copied();
    // The end of a run of bytes that pass `ok`, from `i`.
    let run = |mut j: usize, ok: &dyn Fn(u8) -> bool| {
        while byte(j).is_some_and(ok) {
            j += 1;
        }
        j
    };
    while let Some(c) = byte(i) {
        if c.is_ascii_whitespace() {
            i += 1;
        } else if c.is_ascii_digit() || (c == b'.' && byte(i + 1).is_some_and(|d| d.is_ascii_digit())) {
            // A date literal: YYYY-MM-DD.
            if let Some(d) =
                s.get(i..i + 10).filter(|d| d.as_bytes().get(4) == Some(&b'-')).and_then(DateVal::parse)
            {
                out.push((Tk::Date(d.key.div_euclid(86_400_000)), i));
                i += 10;
                continue;
            }
            let end = run(i, &|b| b.is_ascii_alphanumeric() || b == b'.');
            out.push((Tk::Num(s.get(i..end).unwrap_or("").to_string()), i));
            i = end;
        } else if c.is_ascii_alphabetic() || c == b'_' {
            let end = run(i, &|b| b.is_ascii_alphanumeric() || b == b'_');
            out.push((Tk::Name(s.get(i..end).unwrap_or("").to_string()), i));
            i = end;
        } else if c == b'"' {
            let rest = s.get(i + 1..).unwrap_or("");
            let len = rest.find('"').ok_or((i, "expected '\"'".to_string()))?;
            out.push((Tk::Quoted(rest.get(..len).unwrap_or("").to_string()), i));
            i += len + 2;
        } else if c == b'\'' {
            // Text in single quotes; two quotes stand for one ('it''s').
            let mut j = i + 1;
            let mut text = String::new();
            loop {
                let rest = s.get(j..).ok_or((i, "expected \"'\"".to_string()))?;
                let len = rest.find('\'').ok_or((i, "expected \"'\"".to_string()))?;
                text.push_str(rest.get(..len).unwrap_or(""));
                j += len;
                if byte(j + 1) == Some(b'\'') {
                    text.push('\'');
                    j += 2;
                } else {
                    break;
                }
            }
            out.push((Tk::Text(text), i));
            i = j + 1;
        } else if matches!(c, b'<' | b'>' | b'!') && byte(i + 1) == Some(b'=') {
            let two = match c {
                b'<' => "<=",
                b'>' => ">=",
                _ => "!=",
            };
            out.push((Tk::Sym(two), i));
            i += 2;
        } else if let Some(sym) = sym_of(c) {
            out.push((Tk::Sym(sym), i));
            i += 1;
        } else {
            let ch = s.get(i..).and_then(|r| r.chars().next()).unwrap_or('?');
            return Err((i, format!("unexpected '{ch}'")));
        }
    }
    Ok(out)
}

struct Parser<'a> {
    toks: Vec<(Tk, usize)>,
    pos: usize,
    table: &'a Table,
    end: usize,
}

type PResult = Result<Ex, (usize, String)>;

impl Parser<'_> {
    fn peek(&self) -> Option<&Tk> {
        self.toks.get(self.pos).map(|(t, _)| t)
    }
    fn at(&self) -> usize {
        self.toks.get(self.pos).map_or(self.end, |(_, a)| *a)
    }
    fn is_sym(&self, s: &str) -> bool {
        matches!(self.peek(), Some(Tk::Sym(x)) if *x == s)
    }
    fn is_word(&self, w: &str) -> bool {
        matches!(self.peek(), Some(Tk::Name(x)) if x == w)
    }
    fn expr(&mut self) -> PResult {
        let mut left = self.and()?;
        while self.is_word("or") {
            self.pos += 1;
            left = Ex::Logic(false, Box::new(left), Box::new(self.and()?));
        }
        Ok(left)
    }
    fn and(&mut self) -> PResult {
        let mut left = self.compare()?;
        while self.is_word("and") {
            self.pos += 1;
            left = Ex::Logic(true, Box::new(left), Box::new(self.compare()?));
        }
        Ok(left)
    }
    fn compare(&mut self) -> PResult {
        let left = self.sum()?;
        let op = match self.peek() {
            Some(Tk::Sym("=")) => Cmp::Eq,
            Some(Tk::Sym("!=")) => Cmp::Ne,
            Some(Tk::Sym("<")) => Cmp::Lt,
            Some(Tk::Sym("<=")) => Cmp::Le,
            Some(Tk::Sym(">")) => Cmp::Gt,
            Some(Tk::Sym(">=")) => Cmp::Ge,
            _ => return Ok(left),
        };
        self.pos += 1;
        Ok(Ex::Compare(op, Box::new(left), Box::new(self.sum()?)))
    }
    fn sum(&mut self) -> PResult {
        let mut left = self.term()?;
        while let Some(Tk::Sym(c @ ("+" | "-"))) = self.peek() {
            let op = if *c == "+" { Op::Add } else { Op::Sub };
            self.pos += 1;
            left = Ex::Bin(op, Box::new(left), Box::new(self.term()?));
        }
        Ok(left)
    }
    fn term(&mut self) -> PResult {
        let mut left = self.factor()?;
        while let Some(Tk::Sym(c @ ("*" | "/"))) = self.peek() {
            let op = if *c == "*" { Op::Mul } else { Op::Div };
            self.pos += 1;
            left = Ex::Bin(op, Box::new(left), Box::new(self.factor()?));
        }
        Ok(left)
    }
    fn column(&self, name: &str, at: usize) -> Result<usize, (usize, String)> {
        self.table.column(name).ok_or((at, format!("unknown column '{name}'")))
    }
    /// A name or a quoted name, or the message.
    fn name(&mut self, what: &str) -> Result<String, (usize, String)> {
        let at = self.at();
        match self.toks.get(self.pos).cloned() {
            Some((Tk::Name(n) | Tk::Quoted(n), _)) => {
                self.pos += 1;
                Ok(n)
            }
            _ => Err((at, format!("expected {what}"))),
        }
    }
    fn close(&mut self) -> Result<(), (usize, String)> {
        if !self.is_sym(")") {
            return Err((self.at(), "expected ')'".to_string()));
        }
        self.pos += 1;
        Ok(())
    }
    /// After `(`: values separated by `,` or `;`, up to `)`.
    fn args(&mut self) -> Result<Vec<Ex>, (usize, String)> {
        let mut out = Vec::new();
        if self.is_sym(")") {
            self.pos += 1;
            return Ok(out);
        }
        loop {
            out.push(self.expr()?);
            if self.is_sym(",") || self.is_sym(";") {
                self.pos += 1;
                continue;
            }
            self.close()?;
            return Ok(out);
        }
    }
    fn call(&mut self, name: &str, at: usize) -> PResult {
        let lower = name.to_lowercase();
        let agg = match lower.as_str() {
            "sum" => Some(Agg::Sum),
            "avg" => Some(Agg::Avg),
            "count" => Some(Agg::Count),
            _ => None,
        };
        if let Some(agg) = agg {
            let table = self.name("a table name")?;
            let col = if self.is_sym(".") {
                self.pos += 1;
                Some(self.name("a column after '.'")?)
            } else {
                None
            };
            self.close()?;
            return match (agg, &col) {
                (Agg::Count, Some(_)) => {
                    Err((at, format!("'count' takes a table, not a column: count({table})")))
                }
                (Agg::Sum | Agg::Avg, None) => {
                    Err((at, format!("'{lower}' takes a table and a column: {lower}({table}.COLUMN)")))
                }
                _ => Ok(Ex::Total(agg, table, col)),
            };
        }
        let Some(f) = Func::of(&lower) else {
            return Err((at, format!("unknown function '{name}'")));
        };
        let args = self.args()?;
        let (lo, hi, words) = f.arity();
        if args.len() < lo || args.len() > hi {
            return Err((at, format!("'{}' takes {words}", f.name())));
        }
        if f == Func::Today {
            return Ok(Ex::Today);
        }
        Ok(Ex::Call(f, args))
    }
    fn factor(&mut self) -> PResult {
        let at = self.at();
        let Some((tok, _)) = self.toks.get(self.pos).cloned() else {
            return Err((at, "expected a value".to_string()));
        };
        self.pos += 1;
        match tok {
            Tk::Sym("-") => Ok(Ex::Neg(Box::new(self.factor()?))),
            Tk::Sym("(") => {
                let e = self.expr()?;
                self.close()?;
                Ok(e)
            }
            Tk::Num(n) => {
                if let Some(d) = Dec::parse(&n) {
                    Ok(Ex::Num(d))
                } else if let Some(a) = parse_amount(&n) {
                    Ok(Ex::Amount(a))
                } else {
                    Err((at, format!("'{n}' is not a number or an amount")))
                }
            }
            Tk::Date(d) => Ok(Ex::Date(d)),
            Tk::Text(t) => Ok(Ex::Text(t)),
            Tk::Name(n) if n == "not" => Ok(Ex::Not(Box::new(self.compare()?))),
            Tk::Name(n) if self.is_sym("(") => {
                self.pos += 1;
                self.call(&n, at)
            }
            Tk::Name(n) if n == "today" => Ok(Ex::Today),
            Tk::Name(n) | Tk::Quoted(n) => {
                let c = self.column(&n, at)?;
                if self.is_sym(".") {
                    self.pos += 1;
                    let f = self.name("a column after '.'")?;
                    Ok(Ex::Look(c, f))
                } else {
                    Ok(Ex::Col(c))
                }
            }
            Tk::Sym(c) => Err((at, format!("expected a value, found '{c}'"))),
        }
    }
}

/// A source a lookup column reads (D111): its table, and the column whose value is the key.
pub struct LookupTable {
    pub table: Table,
    pub key: usize,
}

/// Another table whose rows point at this one (D139): `link` is its `choice(from …)` column,
/// `key` this table's column whose values the links hold.
pub struct RelatedTable {
    pub table: Table,
    pub link: usize,
    pub key: usize,
}

/// A table a total names, found or not (the message says why).
pub struct Related {
    pub name: String,
    pub found: Result<RelatedTable, String>,
}

/// The tables the totals of `t`'s calculated columns name (`sum(jobs.total)` gives `jobs`).
pub fn sources(t: &Table) -> Vec<String> {
    fn walk(e: &Ex, out: &mut Vec<String>) {
        match e {
            Ex::Total(_, name, _) => {
                if !out.contains(name) {
                    out.push(name.clone());
                }
            }
            Ex::Neg(x) | Ex::Not(x) => walk(x, out),
            Ex::Logic(_, a, b) | Ex::Compare(_, a, b) | Ex::Bin(_, a, b) => {
                walk(a, out);
                walk(b, out);
            }
            Ex::Call(_, args) => args.iter().for_each(|a| walk(a, out)),
            _ => {}
        }
    }
    let mut out = Vec::new();
    for (c, col) in t.columns.iter().enumerate() {
        let Some(calc) = &col.calc else { continue };
        let earlier = Table { columns: t.columns.get(..c).unwrap_or(&[]).to_vec(), ..Table::default() };
        if let Ok(e) = parse(&calc.text, &earlier) {
            walk(&e, &mut out);
        }
    }
    out
}

fn parse(text: &str, earlier: &Table) -> PResult {
    let toks = lex(text)?;
    let mut p = Parser { toks, pos: 0, table: earlier, end: text.len() };
    let e = p.expr()?;
    match p.toks.get(p.pos) {
        None => Ok(e),
        Some((tok, at)) => Err((*at, format!("unexpected '{}'", tok_text(tok)))),
    }
}

/// A value while evaluating.
#[derive(Clone, Debug)]
enum Val {
    Num(Dec),
    Date(i64),
    Amount(i64, Unit),
    Text(String),
    Bool(bool),
}

struct Env<'a> {
    table: &'a Table,
    /// Per column of `table`, the source a lookup through it reads.
    lookups: &'a [Option<LookupTable>],
    /// The tables totals read; `None` when totals are not followed here (they stay empty).
    related: Option<&'a [Related]>,
    today: Option<i64>,
    off: &'a [i64],
}

impl Env<'_> {
    fn related(&self, name: &str) -> Option<Result<&RelatedTable, &str>> {
        let r = self.related?.iter().find(|r| r.name == name);
        Some(match r {
            Some(r) => r.found.as_ref().map_err(String::as_str),
            None => Err(""),
        })
    }

    /// The kind of value, or a message at the header.
    fn ty(&self, e: &Ex, name: &str) -> Result<Ty, String> {
        Ok(match e {
            Ex::Num(_) => Ty::Num,
            Ex::Amount(_) => Ty::Amount,
            Ex::Today | Ex::Date(_) => Ty::Date,
            Ex::Text(_) => Ty::Text,
            Ex::Col(c) => self.table.columns.get(*c).map_or(Ty::Text, |c| Ty::of(&c.ty)),
            Ex::Look(c, f) => {
                let Some(Some(l)) = self.lookups.get(*c) else {
                    let via = self.table.columns.get(*c).map_or("", |c| c.name.as_str());
                    return Err(format!("'{via}' is not a choice(from …) column (column '{name}')"));
                };
                let i = l.table.column(f).ok_or_else(|| format!("unknown column '{f}' (column '{name}')"))?;
                l.table.columns.get(i).map_or(Ty::Text, |c| Ty::of(&c.ty))
            }
            Ex::Total(agg, table, col) => {
                match self.related(table) {
                    // Not followed here: an empty number.
                    None => {}
                    Some(Err("")) => return Err(format!("unknown source '{table}' (column '{name}')")),
                    Some(Err(why)) => return Err(format!("{why} (column '{name}')")),
                    Some(Ok(r)) => {
                        if let (Agg::Sum | Agg::Avg, Some(f)) = (agg, col) {
                            let i = r
                                .table
                                .column(f)
                                .ok_or_else(|| format!("unknown column '{table}.{f}' (column '{name}')"))?;
                            if r.table.columns.get(i).map_or(Ty::Text, |c| Ty::of(&c.ty)) != Ty::Num {
                                return Err(format!(
                                    "'{table}.{f}' is not a number column (column '{name}')"
                                ));
                            }
                        }
                    }
                }
                Ty::Num
            }
            Ex::Neg(x) => match self.ty(x, name)? {
                t @ (Ty::Num | Ty::Amount) => t,
                t => return Err(format!("cannot subtract '{}' (column '{name}')", t.name())),
            },
            Ex::Not(x) => {
                self.ty(x, name)?;
                Ty::Bool
            }
            Ex::Logic(_, a, b) => {
                self.ty(a, name)?;
                self.ty(b, name)?;
                Ty::Bool
            }
            Ex::Compare(op, a, b) => {
                let (x, y) = (self.ty(a, name)?, self.ty(b, name)?);
                let ordered = matches!((x, y), (Ty::Num, Ty::Num) | (Ty::Date, Ty::Date));
                let equal = matches!((x, y), (Ty::Text, Ty::Text) | (Ty::Bool, Ty::Bool));
                if !(ordered || (equal && matches!(op, Cmp::Eq | Cmp::Ne))) {
                    return Err(format!(
                        "cannot compare '{}' and '{}' (column '{name}')",
                        x.name(),
                        y.name()
                    ));
                }
                Ty::Bool
            }
            Ex::Call(f, args) => self.call_ty(*f, args, name)?,
            Ex::Bin(op, a, b) => {
                let (x, y) = (self.ty(a, name)?, self.ty(b, name)?);
                match (op, x, y) {
                    (_, Ty::Num, Ty::Num) => Ty::Num,
                    (Op::Add | Op::Sub, Ty::Date, Ty::Amount | Ty::Num)
                    | (Op::Add, Ty::Amount | Ty::Num, Ty::Date) => Ty::Date,
                    (Op::Sub, Ty::Date, Ty::Date) => Ty::Num,
                    _ => {
                        return Err(format!(
                            "cannot {} '{}' and '{}' (column '{name}')",
                            op.verb(),
                            x.name(),
                            y.name()
                        ))
                    }
                }
            }
        })
    }

    fn call_ty(&self, f: Func, args: &[Ex], name: &str) -> Result<Ty, String> {
        let tys = args.iter().map(|a| self.ty(a, name)).collect::<Result<Vec<_>, _>>()?;
        let fname = f.name();
        let all = |want: Ty| tys.iter().all(|t| *t == want);
        Ok(match f {
            Func::If => {
                let a = tys.get(1).copied().unwrap_or(Ty::Text);
                if let Some(b) = tys.get(2) {
                    if *b != a {
                        return Err(format!("'if' gives a {} or a {} (column '{name}')", a.name(), b.name()));
                    }
                }
                a
            }
            Func::Round | Func::Abs => {
                if !all(Ty::Num) {
                    return Err(format!("'{fname}' needs numbers (column '{name}')"));
                }
                Ty::Num
            }
            Func::Min | Func::Max => {
                if all(Ty::Num) {
                    Ty::Num
                } else if all(Ty::Date) {
                    Ty::Date
                } else {
                    return Err(format!("'{fname}' needs numbers or dates (column '{name}')"));
                }
            }
            Func::Concat | Func::Join => Ty::Text,
            Func::Days => {
                if !all(Ty::Date) {
                    return Err(format!("'days' needs two dates (column '{name}')"));
                }
                Ty::Num
            }
            Func::Today => Ty::Date,
        })
    }

    fn val(&self, e: &Ex, cells: &[String]) -> Option<Val> {
        match e {
            Ex::Num(d) => Some(Val::Num(*d)),
            Ex::Amount(a) => Some(Val::Amount(a.n, a.unit)),
            Ex::Today => self.today.map(Val::Date),
            Ex::Date(d) => Some(Val::Date(*d)),
            Ex::Text(t) => Some(Val::Text(t.clone())),
            Ex::Col(c) => typed(self.table.columns.get(*c).map(|c| &c.ty), cells.get(*c)?),
            Ex::Look(c, f) => {
                let l = self.lookups.get(*c)?.as_ref()?;
                let key = cells.get(*c)?.trim().to_lowercase();
                if key.is_empty() {
                    return None;
                }
                let r =
                    l.table.records.iter().find(|r| l.table.cell(r, l.key).trim().to_lowercase() == key)?;
                let i = l.table.column(f)?;
                typed(l.table.columns.get(i).map(|c| &c.ty), l.table.cell(r, i))
            }
            Ex::Total(agg, table, col) => {
                let r = self.related(table)?.ok()?;
                let key = cells.get(r.key).map(|k| k.trim().to_lowercase()).unwrap_or_default();
                let rows =
                    r.table.records.iter().filter(|rec| {
                        !key.is_empty() && r.table.cell(rec, r.link).trim().to_lowercase() == key
                    });
                if *agg == Agg::Count {
                    return Some(Val::Num(Dec { m: i128::try_from(rows.count()).ok()?, s: 0 }));
                }
                let i = r.table.column(col.as_deref()?)?;
                let ty = r.table.columns.get(i).map(|c| &c.ty);
                let values: Vec<Dec> = rows
                    .filter_map(|rec| match typed(ty, r.table.cell(rec, i)) {
                        Some(Val::Num(d)) => Some(d),
                        _ => None,
                    })
                    .collect();
                if *agg == Agg::Sum {
                    Some(Val::Num(Dec::sum(&values)))
                } else {
                    Dec::avg(&values).map(Val::Num)
                }
            }
            Ex::Neg(x) => match self.val(x, cells)? {
                Val::Num(d) => Some(Val::Num(Dec { m: d.m.checked_neg()?, s: d.s })),
                Val::Amount(n, u) => Some(Val::Amount(-n, u)),
                _ => None,
            },
            Ex::Not(x) => Some(Val::Bool(!truthy(self.val(x, cells).as_ref()))),
            Ex::Logic(and, a, b) => {
                let x = truthy(self.val(a, cells).as_ref());
                Some(Val::Bool(if *and {
                    x && truthy(self.val(b, cells).as_ref())
                } else {
                    x || truthy(self.val(b, cells).as_ref())
                }))
            }
            Ex::Compare(op, a, b) => {
                let (x, y) = (self.val(a, cells)?, self.val(b, cells)?);
                compare(*op, &x, &y).map(Val::Bool)
            }
            Ex::Call(f, args) => self.call(*f, args, cells),
            Ex::Bin(op, a, b) => {
                let (x, y) = (self.val(a, cells)?, self.val(b, cells)?);
                match (op, x, y) {
                    (_, Val::Num(p), Val::Num(q)) => arith(*op, p, q).map(Val::Num),
                    (Op::Add | Op::Sub, Val::Date(d), Val::Amount(n, u)) => {
                        let sign = if *op == Op::Sub { -1 } else { 1 };
                        shift(d, sign, Amount { n, unit: u }, self.off).map(Val::Date)
                    }
                    (Op::Add, Val::Amount(n, u), Val::Date(d)) => {
                        shift(d, 1, Amount { n, unit: u }, self.off).map(Val::Date)
                    }
                    (Op::Add | Op::Sub, Val::Date(d), Val::Num(n)) => {
                        let days = whole(n)?;
                        Some(Val::Date(if *op == Op::Sub { d - days } else { d + days }))
                    }
                    (Op::Add, Val::Num(n), Val::Date(d)) => Some(Val::Date(d + whole(n)?)),
                    (Op::Sub, Val::Date(p), Val::Date(q)) => {
                        Some(Val::Num(Dec { m: i128::from(p - q), s: 0 }))
                    }
                    _ => None,
                }
            }
        }
    }

    fn call(&self, f: Func, args: &[Ex], cells: &[String]) -> Option<Val> {
        let arg = |i: usize| args.get(i).and_then(|a| self.val(a, cells));
        match f {
            Func::If => {
                if truthy(arg(0).as_ref()) {
                    arg(1)
                } else {
                    arg(2)
                }
            }
            Func::Round => {
                let Val::Num(x) = arg(0)? else { return None };
                let places = match args.get(1) {
                    None => 0,
                    Some(_) => match arg(1)? {
                        Val::Num(p) => u32::try_from(whole(p)?).ok().filter(|n| *n <= 15)?,
                        _ => return None,
                    },
                };
                round(x, places).map(Val::Num)
            }
            Func::Abs => match arg(0)? {
                Val::Num(x) => Some(Val::Num(Dec { m: x.m.checked_abs()?, s: x.s })),
                _ => None,
            },
            Func::Min | Func::Max => {
                // Empty values are left out, as a spreadsheet's MIN and MAX do.
                let mut best: Option<Val> = None;
                for i in 0..args.len() {
                    let Some(v) = arg(i) else { continue };
                    let better = match (&best, &v) {
                        (None, Val::Num(_) | Val::Date(_)) => true,
                        (Some(Val::Num(b)), Val::Num(x)) => {
                            (f == Func::Min && x < b) || (f == Func::Max && x > b)
                        }
                        (Some(Val::Date(b)), Val::Date(x)) => {
                            (f == Func::Min && x < b) || (f == Func::Max && x > b)
                        }
                        _ => return None,
                    };
                    if better {
                        best = Some(v);
                    }
                }
                best
            }
            Func::Concat => Some(Val::Text(
                (0..args.len()).map(|i| arg(i).map(|v| text_of(&v)).unwrap_or_default()).collect(),
            )),
            Func::Join => {
                let sep = arg(0).map(|v| text_of(&v)).unwrap_or_default();
                let parts: Vec<String> = (1..args.len())
                    .map(|i| arg(i).map(|v| text_of(&v)).unwrap_or_default())
                    .filter(|p| !p.is_empty())
                    .collect();
                Some(Val::Text(parts.join(&sep)))
            }
            Func::Days => match (arg(0)?, arg(1)?) {
                (Val::Date(a), Val::Date(b)) => Some(Val::Num(Dec { m: i128::from(b - a), s: 0 })),
                _ => None,
            },
            Func::Today => self.today.map(Val::Date),
        }
    }
}

/// Whether a value counts as yes: an empty value is no, so is 0 and empty text.
fn truthy(v: Option<&Val>) -> bool {
    match v {
        None => false,
        Some(Val::Bool(b)) => *b,
        Some(Val::Num(d)) => d.m != 0,
        Some(Val::Text(t)) => !t.is_empty(),
        Some(Val::Date(_) | Val::Amount(..)) => true,
    }
}

/// Text and yes/no are equal or not (text ignoring case); numbers and dates are ordered.
fn compare(op: Cmp, x: &Val, y: &Val) -> Option<bool> {
    let ord = match (x, y) {
        (Val::Num(a), Val::Num(b)) => a.cmp(b),
        (Val::Date(a), Val::Date(b)) => a.cmp(b),
        (Val::Text(_), Val::Text(_)) | (Val::Bool(_), Val::Bool(_)) => {
            let same = match (x, y) {
                (Val::Text(a), Val::Text(b)) => a.to_lowercase() == b.to_lowercase(),
                (Val::Bool(a), Val::Bool(b)) => a == b,
                _ => false,
            };
            return match op {
                Cmp::Eq => Some(same),
                Cmp::Ne => Some(!same),
                _ => None,
            };
        }
        _ => return None,
    };
    Some(match op {
        Cmp::Eq => ord.is_eq(),
        Cmp::Ne => ord.is_ne(),
        Cmp::Lt => ord.is_lt(),
        Cmp::Le => ord.is_le(),
        Cmp::Gt => ord.is_gt(),
        Cmp::Ge => ord.is_ge(),
    })
}

/// `d` with exactly `places` digits after the point, halves rounded away from zero (D139).
fn round(d: Dec, places: u32) -> Option<Dec> {
    if places >= d.s {
        return Some(Dec { m: d.m.checked_mul(10i128.checked_pow(places - d.s)?)?, s: places });
    }
    let p = 10i128.checked_pow(d.s - places)?;
    let abs = d.m.checked_abs()?;
    let mut q = abs / p;
    if (abs % p) * 2 >= p {
        q += 1;
    }
    Some(Dec { m: if d.m < 0 { -q } else { q }, s: places })
}

/// A cell as a value of its column's kind; `None` when empty or not of that kind.
fn typed(ty: Option<&ColType>, cell: &str) -> Option<Val> {
    let v = cell.trim();
    if v.is_empty() {
        return None;
    }
    match ty.map_or(Ty::Text, Ty::of) {
        Ty::Num => match ty {
            Some(ColType::Rating(_)) => {
                super::types::rating_of(v).map(|n| Val::Num(Dec { m: i128::from(n), s: 0 }))
            }
            _ => Dec::parse(v).map(Val::Num),
        },
        Ty::Date => DateVal::parse(v).map(|d| Val::Date(d.key.div_euclid(86_400_000))),
        Ty::Bool => parse_bool(v).map(Val::Bool),
        _ => Some(Val::Text(v.to_string())),
    }
}

/// A whole number of days.
fn whole(d: Dec) -> Option<i64> {
    let p = 10i128.checked_pow(d.s)?;
    if d.m % p != 0 {
        return None;
    }
    i64::try_from(d.m / p).ok()
}

/// Exact arithmetic (D120): the result keeps at least its operands' largest scale; a division
/// keeps 15 digits after the point, rounding half to even; trailing zeros beyond the operands'
/// scale are dropped. `None` on overflow or a division by zero.
fn arith(op: Op, a: Dec, b: Dec) -> Option<Dec> {
    let keep = a.s.max(b.s);
    let at = |d: Dec, s: u32| d.m.checked_mul(10i128.checked_pow(s - d.s)?);
    let raw = match op {
        Op::Add => Dec { m: at(a, keep)?.checked_add(at(b, keep)?)?, s: keep },
        Op::Sub => Dec { m: at(a, keep)?.checked_sub(at(b, keep)?)?, s: keep },
        Op::Mul => Dec { m: a.m.checked_mul(b.m)?, s: a.s + b.s },
        Op::Div => {
            if b.m == 0 {
                return None;
            }
            // a / b at scale 15: (a.m * 10^(15 + b.s - a.s)) / b.m, rounded half to even.
            let shift = 15 + b.s;
            let num = if shift >= a.s {
                a.m.checked_mul(10i128.checked_pow(shift - a.s)?)?
            } else {
                a.m / 10i128.checked_pow(a.s - shift)?
            };
            let (q, r) = (num / b.m, num % b.m);
            let twice = r.unsigned_abs().checked_mul(2)?;
            let den = b.m.unsigned_abs();
            let neg = (num < 0) != (b.m < 0);
            let up = twice > den || (twice == den && q % 2 != 0);
            let q = if up && r != 0 {
                if neg {
                    q - 1
                } else {
                    q + 1
                }
            } else {
                q
            };
            Dec { m: q, s: 15 }
        }
    };
    let mut d = raw;
    while d.s > keep && d.m % 10 == 0 {
        d.m /= 10;
        d.s -= 1;
    }
    Some(d)
}

fn text_of(v: &Val) -> String {
    match v {
        Val::Num(d) => d.to_text(),
        Val::Date(d) => {
            let (y, m, dd) = civil_from_days(*d);
            format!("{y:04}-{m:02}-{dd:02}")
        }
        Val::Amount(..) => String::new(),
        Val::Text(t) => t.clone(),
        Val::Bool(b) => (if *b { "yes" } else { "no" }).to_string(),
    }
}

/// Fills the calculated columns of `t` (D120): types them, reports header problems, and writes
/// each record's value. `lookups` holds, per column, the source a lookup through it reads;
/// `related` the tables totals read (`None`: totals are not followed here and stay empty);
/// `today` is the host's date (day number); `off` the document's holidays.
pub fn fill(
    t: &mut Table,
    lookups: &[Option<LookupTable>],
    related: Option<&[Related]>,
    today: Option<i64>,
    off: &[i64],
) -> Vec<(bool, Found)> {
    let mut out = Vec::new();
    for c in 0..t.columns.len() {
        // A column that follows a value (D175): its empty cells hold what the sum gives, and
        // say so; a cell with something written is left as written.
        if let Some((text, at, doc)) = t
            .columns
            .get(c)
            .and_then(|col| col.rules.follows.clone().map(|f| (f, col.rules.at, col.rules.doc)))
        {
            let name = t.columns.get(c).map(|col| col.name.clone()).unwrap_or_default();
            let earlier = Table { columns: t.columns.get(..c).unwrap_or(&[]).to_vec(), ..Table::default() };
            let parsed = parse(&text, &earlier).map_err(|(_, m)| m).and_then(|e| {
                let env = Env { table: t, lookups, related, today, off };
                env.ty(&e, &name).map(|_| e)
            });
            match parsed {
                Err(message) => out.push((
                    doc,
                    Found { error: false, at, message: format!("follows: {message} (column '{name}')") },
                )),
                Ok(e) => {
                    let values: Vec<Option<String>> = t
                        .records
                        .iter()
                        .map(|r| {
                            if r.cells.get(c).is_some_and(|x| !x.text.trim().is_empty()) {
                                return None;
                            }
                            let cells: Vec<String> = r.cells.iter().map(|x| x.text.clone()).collect();
                            let env = Env { table: t, lookups, related, today, off };
                            Some(env.val(&e, &cells).map(|v| text_of(&v)).unwrap_or_default())
                        })
                        .collect();
                    for (r, v) in t.records.iter_mut().zip(values) {
                        if let (Some(cell), Some(v)) = (r.cells.get_mut(c), v) {
                            cell.text = v;
                            cell.followed = true;
                        }
                    }
                }
            }
            continue;
        }
        let Some(calc) = t.columns.get(c).and_then(|col| col.calc.clone()) else { continue };
        let name = t.columns.get(c).map(|col| col.name.clone()).unwrap_or_default();
        // A JSON or records key of that name is not used (CSV has no field for it).
        let written = t.records.iter().filter_map(|r| r.cells.get(c)).find(|x| !x.text.trim().is_empty());
        if let Some(cell) = written {
            out.push((
                false,
                Found {
                    error: false,
                    at: cell.at,
                    message: format!("column '{name}' is calculated: '{name}' is ignored"),
                },
            ));
        }
        // Earlier columns only: a later one (or itself) is not there yet.
        let earlier = Table { columns: t.columns.get(..c).unwrap_or(&[]).to_vec(), ..Table::default() };
        let parsed = parse(&calc.text, &earlier);
        let env = Env { table: t, lookups, related, today, off };
        let checked = parsed
            .map_err(|(at, m)| (calc.at + at, format!("{m} (column '{name}')")))
            .and_then(|e| env.ty(&e, &name).map(|ty| (e, ty)).map_err(|m| (calc.at, m)));
        let (e, ty) = match checked {
            Ok(x) => x,
            Err((at, message)) => {
                out.push((calc.doc, Found { error: false, at, message }));
                if let Some(col) = t.columns.get_mut(c) {
                    col.ty = ColType::Text;
                }
                for r in &mut t.records {
                    if let Some(cell) = r.cells.get_mut(c) {
                        cell.text.clear();
                    }
                }
                continue;
            }
        };
        let col_ty = match (ty, &e) {
            (Ty::Num, _) => ColType::Number,
            (Ty::Date, _) => ColType::Date,
            (_, Ex::Col(i)) => t.columns.get(*i).map_or(ColType::Text, |x| x.ty.clone()),
            (Ty::Bool, _) => ColType::Bool,
            _ => ColType::Text,
        };
        if let Some(col) = t.columns.get(c) {
            if col.declared && col.ty != col_ty {
                out.push((
                    calc.doc,
                    Found {
                        error: false,
                        at: calc.at,
                        message: format!("column '{name}' is a {}", col_ty.name()),
                    },
                ));
            }
        }
        let values: Vec<String> = t
            .records
            .iter()
            .map(|r| {
                let cells: Vec<String> = r.cells.iter().map(|x| x.text.clone()).collect();
                let env = Env { table: t, lookups, related, today, off };
                env.val(&e, &cells).map(|v| text_of(&v)).unwrap_or_default()
            })
            .collect();
        for (r, v) in t.records.iter_mut().zip(values) {
            if let Some(cell) = r.cells.get_mut(c) {
                cell.text = v;
                cell.bad = false;
            }
        }
        if let Some(col) = t.columns.get_mut(c) {
            col.ty = col_ty;
            col.declared = true;
        }
    }
    out
}

fn tok_text(t: &Tk) -> String {
    match t {
        Tk::Num(s) | Tk::Name(s) => s.clone(),
        Tk::Quoted(s) => format!("\"{s}\""),
        Tk::Text(s) => format!("'{s}'"),
        Tk::Date(d) => {
            let (y, m, dd) = civil_from_days(*d);
            format!("{y:04}-{m:02}-{dd:02}")
        }
        Tk::Sym(c) => (*c).to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn splitting() {
        assert_eq!(split("review: date = start + 3w"), Some(("review: date ", "start + 3w", 15)));
        assert_eq!(split("s:choice(a|b)"), None);
        assert_eq!(split("= 1"), None);
        assert_eq!(split("late = if(a = b; 1; 2)"), Some(("late ", "if(a = b; 1; 2)", 7)));
    }

    #[test]
    fn rules_after_an_expression() {
        let at = |s: &'static str| rules_at(s).and_then(|i| s.get(i..));
        assert_eq!(at("a + b hidden"), Some("hidden"));
        assert_eq!(
            at("if(\"home goals\" > 0; 'home'; 'away') hidden help 'Who wins'"),
            Some("hidden help 'Who wins'")
        );
        assert_eq!(at("sum(\"data/picks.csv\".points) readonly"), Some("readonly"));
        assert_eq!(at("3w hidden"), Some("hidden"));
        // A rule word that is a value (first, after an operator, through a lookup, in quotes or
        // brackets) is not a rule.
        for none in [
            "hidden",
            "a + hidden",
            "a and hidden",
            "client.hidden",
            "concat('a hidden'; b)",
            "min(a; b)",
            "if(a; hidden; b)",
            "'it''s' + ",
            "'open",
        ] {
            assert_eq!(at(none), None, "{none}");
        }
    }

    #[test]
    fn exact_arithmetic() {
        let d = |s: &str| Dec::parse(s).unwrap();
        let t = |o, a: &str, b: &str| arith(o, d(a), d(b)).map(Dec::to_text);
        assert_eq!(t(Op::Mul, "10.50", "2").as_deref(), Some("21.00"));
        assert_eq!(t(Op::Mul, "1.5", "2").as_deref(), Some("3.0"));
        assert_eq!(t(Op::Div, "10", "4").as_deref(), Some("2.5"));
        assert_eq!(t(Op::Div, "1", "3").as_deref(), Some("0.333333333333333"));
        assert_eq!(t(Op::Div, "2", "3").as_deref(), Some("0.666666666666667"));
        assert_eq!(t(Op::Div, "1", "0"), None);
        assert_eq!(t(Op::Sub, "0.1", "0.3").as_deref(), Some("-0.2"));
    }

    #[test]
    fn rounding() {
        let r = |s: &str, p| round(Dec::parse(s).unwrap(), p).map(Dec::to_text);
        assert_eq!(r("2.5", 0).as_deref(), Some("3"));
        assert_eq!(r("-2.5", 0).as_deref(), Some("-3"));
        assert_eq!(r("3.14159", 2).as_deref(), Some("3.14"));
        assert_eq!(r("2", 2).as_deref(), Some("2.00"));
        assert_eq!(r("0.125", 2).as_deref(), Some("0.13"));
    }

    #[test]
    fn errors_name_the_problem() {
        let t = Table::default();
        let e = |s: &str| parse(s, &t).err().map(|(_, m)| m);
        assert_eq!(e("frob(1)").as_deref(), Some("unknown function 'frob'"));
        assert_eq!(e("round()").as_deref(), Some("'round' takes 1 or 2 values"));
        assert_eq!(e("count(jobs.x)").as_deref(), Some("'count' takes a table, not a column: count(jobs)"));
        assert_eq!(e("sum(jobs)").as_deref(), Some("'sum' takes a table and a column: sum(jobs.COLUMN)"));
        assert_eq!(e("'open").as_deref(), Some("expected \"'\""));
        assert!(e("if(1 < 2, 'it''s', 'no')").is_none());
    }
}
