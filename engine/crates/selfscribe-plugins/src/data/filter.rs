//! The filter language (D81): a predicate over one record, parsed into a tree. No eval.

use super::dates::{relative, shift};
use super::spec::{Tok, Token};
use super::table::{Record, Table};
use super::types::{list_items, parse_bool, rating_of, text_cmp, ColType, DateVal, Dec};
use std::cmp::Ordering;

/// A comparison operator.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Op {
    Eq,
    Ne,
    Lt,
    Le,
    Gt,
    Ge,
    Contains,
}

impl Op {
    pub fn name(self) -> &'static str {
        match self {
            Op::Eq => "=",
            Op::Ne => "!=",
            Op::Lt => "<",
            Op::Le => "<=",
            Op::Gt => ">",
            Op::Ge => ">=",
            Op::Contains => "contains",
        }
    }
}

/// A filter expression; values are kept as written.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Expr {
    Test { col: usize, op: Option<Op>, values: Vec<String> },
    And(Vec<Expr>),
    Or(Vec<Expr>),
    Not(Box<Expr>),
}

/// A parsed filter: its top-level `and` terms with their source text (the chips, D81).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Filter {
    pub terms: Vec<(String, Expr)>,
}

/// A filter error at a byte offset of the view text.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct FilterError {
    pub at: usize,
    pub message: String,
}

struct P<'a> {
    toks: &'a [Token],
    i: usize,
    table: &'a Table,
}

type R<T> = Result<T, FilterError>;

/// Parses and checks a filter (D81). The first problem is the error.
pub fn parse(toks: &[Token], text: &str, table: &Table) -> R<Filter> {
    let mut p = P { toks, i: 0, table };
    let mut terms: Vec<(usize, usize, Expr)> = Vec::new();
    loop {
        let from = p.i;
        let e = p.unary()?;
        terms.push((from, p.i, e));
        if p.word_is("and") {
            p.i += 1;
            p.need_more("and")?;
            continue;
        }
        break;
    }
    if p.word_is("or") {
        let first: Vec<Expr> = terms.drain(..).map(|(_, _, e)| e).collect();
        let lhs = if first.len() == 1 {
            first.into_iter().next().unwrap_or(Expr::And(Vec::new()))
        } else {
            Expr::And(first)
        };
        let mut alts = vec![lhs];
        while p.word_is("or") {
            p.i += 1;
            p.need_more("or")?;
            alts.push(p.and()?);
        }
        terms.push((0, p.i, Expr::Or(alts)));
    }
    if let Some(t) = p.toks.get(p.i) {
        return Err(FilterError { at: t.start, message: format!("unexpected '{}'", t.shown()) });
    }
    let slice = |a: usize, b: usize| -> String {
        let (Some(s), Some(e)) = (toks.get(a), b.checked_sub(1).and_then(|k| toks.get(k))) else {
            return String::new();
        };
        text.get(s.start..e.end).unwrap_or("").to_string()
    };
    Ok(Filter { terms: terms.into_iter().map(|(a, b, e)| (slice(a, b), e)).collect() })
}

impl P<'_> {
    fn peek(&self) -> Option<&Token> {
        self.toks.get(self.i)
    }

    fn word_is(&self, w: &str) -> bool {
        self.peek().and_then(Token::word) == Some(w)
    }

    fn need_more(&self, after: &str) -> R<()> {
        if self.peek().is_none() {
            let at = self.toks.get(self.i.saturating_sub(1)).map_or(0, |t| t.start);
            return Err(FilterError { at, message: format!("expected a column after '{after}'") });
        }
        Ok(())
    }

    fn or(&mut self) -> R<Expr> {
        let mut alts = vec![self.and()?];
        while self.word_is("or") {
            self.i += 1;
            self.need_more("or")?;
            alts.push(self.and()?);
        }
        Ok(if alts.len() == 1 { alts.pop().unwrap_or(Expr::Or(Vec::new())) } else { Expr::Or(alts) })
    }

    fn and(&mut self) -> R<Expr> {
        let mut all = vec![self.unary()?];
        while self.word_is("and") {
            self.i += 1;
            self.need_more("and")?;
            all.push(self.unary()?);
        }
        Ok(if all.len() == 1 { all.pop().unwrap_or(Expr::And(Vec::new())) } else { Expr::And(all) })
    }

    fn unary(&mut self) -> R<Expr> {
        if self.word_is("not") {
            self.i += 1;
            self.need_more("not")?;
            return Ok(Expr::Not(Box::new(self.unary()?)));
        }
        if self.peek().is_some_and(|t| t.tok == Tok::LParen) {
            let open = self.peek().map_or(0, |t| t.start);
            self.i += 1;
            self.need_more("(")?;
            let e = self.or()?;
            if self.peek().is_some_and(|t| t.tok == Tok::RParen) {
                self.i += 1;
                return Ok(e);
            }
            return Err(FilterError { at: open, message: "expected ')'".into() });
        }
        self.test()
    }

    fn test(&mut self) -> R<Expr> {
        let Some(t) = self.peek().cloned() else {
            return Err(FilterError { at: 0, message: "expected a column".into() });
        };
        let name = match &t.tok {
            Tok::Quoted(s) => s.clone(),
            Tok::Word(w) if !matches!(w.as_str(), "and" | "or" | "not" | "contains") => w.clone(),
            _ => {
                return Err(FilterError {
                    at: t.start,
                    message: format!("expected a column, found '{}'", t.shown()),
                })
            }
        };
        let Some(col) = self.table.column(&name) else {
            return Err(FilterError { at: t.start, message: format!("unknown column '{name}'") });
        };
        self.i += 1;
        let op = match self.peek().map(|t| &t.tok) {
            Some(Tok::Op(o)) => Some(match *o {
                "=" => Op::Eq,
                "!=" => Op::Ne,
                "<" => Op::Lt,
                "<=" => Op::Le,
                ">" => Op::Gt,
                _ => Op::Ge,
            }),
            Some(Tok::Word(w)) if w == "contains" => Some(Op::Contains),
            _ => None,
        };
        let Some(op) = op else { return Ok(Expr::Test { col, op: None, values: Vec::new() }) };
        let op_tok = self.peek().cloned();
        self.i += 1;
        let mut values = Vec::new();
        loop {
            let v = self.peek().cloned().filter(|t| matches!(t.tok, Tok::Word(_) | Tok::Quoted(_)));
            let Some(v) = v else {
                let at = op_tok.as_ref().map_or(0, |t| t.start);
                let after = if values.is_empty() { op.name().to_string() } else { "|".to_string() };
                return Err(FilterError { at, message: format!("expected a value after '{after}'") });
            };
            self.i += 1;
            let text = v.text().unwrap_or("").to_string();
            self.check_value(col, &text, v.start)?;
            values.push(text);
            match self.peek() {
                Some(b) if b.tok == Tok::Bar => {
                    if !matches!(op, Op::Eq | Op::Ne | Op::Contains) {
                        return Err(FilterError {
                            at: b.start,
                            message: "'|' needs =, != or contains".into(),
                        });
                    }
                    self.i += 1;
                }
                _ => break,
            }
        }
        Ok(Expr::Test { col, op: Some(op), values })
    }

    /// The value checks of D80 for a comparison value.
    fn check_value(&self, col: usize, v: &str, at: usize) -> R<()> {
        let Some(c) = self.table.columns.get(col) else { return Ok(()) };
        let ok = match &c.ty {
            ColType::Number => Dec::parse(v).is_some(),
            ColType::Date => DateVal::parse(v).is_some() || relative(v).is_some(),
            ColType::Bool | ColType::Toggle => parse_bool(v).is_some(),
            ColType::Rating(_) => rating_of(v).is_some(),
            ColType::Choice(values) => values.iter().any(|x| x == v),
            ColType::Text | ColType::List | ColType::Url | ColType::Suggest(_) | ColType::Signature => true,
        };
        if ok {
            Ok(())
        } else {
            Err(FilterError { at, message: c.ty.bad_message(v, &c.name) })
        }
    }
}

/// A date a filter value stands for: the date and whether it has a time.
fn value_date(v: &str, today: Option<DateVal>, off: &[i64]) -> Option<Option<DateVal>> {
    if let Some((sign, amount)) = relative(v) {
        let Some(t) = today else { return Some(None) };
        let day = shift(t.key.div_euclid(86_400_000), sign, amount, off)?;
        let (y, m, d) = civil_from_days(day);
        return Some(Some(DateVal { key: day * 86_400_000, ymd: (y, m, d), has_time: false }));
    }
    DateVal::parse(v).map(Some)
}

/// The date of a day number (inverse of `days_from_civil`).
pub fn civil_from_days(z: i64) -> (i32, u32, u32) {
    let z = z + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let m = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    ((y + i64::from(m <= 2)) as i32, m, d)
}

/// Evaluates a test on one record. `today` comes from the host (D81); `off` are the
/// document's holidays (D119), sorted day numbers.
pub fn eval(e: &Expr, r: &Record, t: &Table, today: Option<DateVal>, off: &[i64]) -> bool {
    match e {
        Expr::And(all) => all.iter().all(|x| eval(x, r, t, today, off)),
        Expr::Or(any) => any.iter().any(|x| eval(x, r, t, today, off)),
        Expr::Not(x) => !eval(x, r, t, today, off),
        Expr::Test { col, op, values } => {
            let cell = t.cell(r, *col).trim();
            let ty = t.columns.get(*col).map_or(&ColType::Text, |c| &c.ty);
            let Some(op) = op else {
                return match ty {
                    ColType::Bool | ColType::Toggle => parse_bool(cell) == Some(true),
                    ColType::Rating(_) => rating_of(cell).is_some_and(|n| n > 0),
                    _ => !cell.is_empty(),
                };
            };
            // A test on `today` without a host date is not applied (D81).
            if today.is_none() && *ty == ColType::Date && values.iter().any(|v| relative(v).is_some()) {
                return true;
            }
            if cell.is_empty() {
                return *op == Op::Ne;
            }
            match op {
                Op::Eq => values
                    .iter()
                    .any(|v| matches!(compare(ty, cell, v, today, off), Some(None | Some(Ordering::Equal)))),
                Op::Ne => values
                    .iter()
                    .all(|v| !matches!(compare(ty, cell, v, today, off), Some(Some(Ordering::Equal)))),
                Op::Contains => values.iter().any(|v| contains(ty, cell, v)),
                _ => {
                    let Some(v) = values.first() else { return false };
                    match compare(ty, cell, v, today, off) {
                        None => false,
                        Some(None) => true,
                        Some(Some(o)) => match op {
                            Op::Lt => o == Ordering::Less,
                            Op::Le => o != Ordering::Greater,
                            Op::Gt => o == Ordering::Greater,
                            _ => o != Ordering::Less,
                        },
                    }
                }
            }
        }
    }
}

fn contains(ty: &ColType, cell: &str, v: &str) -> bool {
    let v = v.to_lowercase();
    match ty {
        ColType::List => list_items(cell).iter().any(|i| i.to_lowercase().contains(&v)),
        _ => cell.to_lowercase().contains(&v),
    }
}

/// How `cell` compares with `v`: `None` when they cannot be compared (a bad cell), `Some(None)`
/// when the test is not applied (`today` without a host date).
fn compare(
    ty: &ColType,
    cell: &str,
    v: &str,
    today: Option<DateVal>,
    off: &[i64],
) -> Option<Option<Ordering>> {
    match ty {
        ColType::Number => Some(Some(Dec::parse(cell)?.cmp(&Dec::parse(v)?))),
        ColType::Date => {
            let c = DateVal::parse(cell)?;
            let Some(val) = value_date(v, today, off)? else { return Some(None) };
            Some(Some(if val.has_time { c.key.cmp(&val.key) } else { c.ymd.cmp(&val.ymd) }))
        }
        ColType::Bool | ColType::Toggle => Some(Some(parse_bool(cell)?.cmp(&parse_bool(v)?))),
        ColType::Rating(_) => Some(Some(rating_of(cell)?.cmp(&rating_of(v)?))),
        ColType::Choice(values) => {
            let a = values.iter().position(|x| x == cell)?;
            let b = values.iter().position(|x| x == v)?;
            Some(Some(a.cmp(&b)))
        }
        ColType::List => {
            let lv = v.to_lowercase();
            if list_items(cell).iter().any(|i| i.to_lowercase() == lv) {
                return Some(Some(Ordering::Equal));
            }
            let o = cell.to_lowercase().cmp(&lv);
            Some(Some(if o == Ordering::Equal { Ordering::Less } else { o }))
        }
        ColType::Text | ColType::Url | ColType::Suggest(_) | ColType::Signature => {
            Some(Some(cell.to_lowercase().cmp(&v.to_lowercase())))
        }
    }
}

/// Orders two cells of a column for `sort` (D80): valid values by type, then cells that do not
/// fit the type by text; empty cells always last (handled by the caller).
pub fn order(ty: &ColType, a: &str, b: &str) -> Ordering {
    match ty {
        ColType::Number => match (Dec::parse(a), Dec::parse(b)) {
            (Some(x), Some(y)) => x.cmp(&y),
            (Some(_), None) => Ordering::Less,
            (None, Some(_)) => Ordering::Greater,
            (None, None) => text_cmp(a, b),
        },
        ColType::Date => match (DateVal::parse(a), DateVal::parse(b)) {
            (Some(x), Some(y)) => x.key.cmp(&y.key),
            (Some(_), None) => Ordering::Less,
            (None, Some(_)) => Ordering::Greater,
            (None, None) => text_cmp(a, b),
        },
        ColType::Rating(_) => match (rating_of(a), rating_of(b)) {
            (Some(x), Some(y)) => x.cmp(&y),
            (Some(_), None) => Ordering::Less,
            (None, Some(_)) => Ordering::Greater,
            (None, None) => text_cmp(a, b),
        },
        ColType::Bool | ColType::Toggle => match (parse_bool(a), parse_bool(b)) {
            (Some(x), Some(y)) => x.cmp(&y),
            (Some(_), None) => Ordering::Less,
            (None, Some(_)) => Ordering::Greater,
            (None, None) => text_cmp(a, b),
        },
        ColType::Choice(values) => {
            match (values.iter().position(|x| x == a), values.iter().position(|x| x == b)) {
                (Some(x), Some(y)) => x.cmp(&y),
                (Some(_), None) => Ordering::Less,
                (None, Some(_)) => Ordering::Greater,
                (None, None) => text_cmp(a, b),
            }
        }
        ColType::Text | ColType::List | ColType::Url | ColType::Suggest(_) | ColType::Signature => {
            text_cmp(a, b)
        }
    }
}

/// True when `a` fits its column's type (bad cells sort after good ones, not reversed).
pub fn fits(ty: &ColType, a: &str) -> bool {
    ty.accepts(a)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn days() {
        for d in [-719_468, -1, 0, 1, 20_000, 2_932_896] {
            let (y, m, dd) = civil_from_days(d);
            assert_eq!(super::super::types::days_from_civil(y, m, dd), d);
        }
        assert_eq!(
            relative("today-3"),
            Some((-1, super::super::dates::Amount { n: 3, unit: super::super::dates::Unit::Day }))
        );
        assert_eq!(relative("todays"), None);
    }
}
