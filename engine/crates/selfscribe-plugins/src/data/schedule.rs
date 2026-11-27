//! Dates that follow other dates (D225): a plan written as links rather than as fixed days.
//!
//! In a date column a cell may hold, instead of a date:
//! - `+AMOUNT` or `-AMOUNT` (`+4wd`, `+3d`, `-1w`): in a record's first date column, that much
//!   after (before) the record above starts; in a later date column, that much after the
//!   record's own date in the column before it (an end four working days after the start).
//! - `&`, `&+AMOUNT`, `&-AMOUNT`: after what the record waits for ends: the latest last date
//!   of the records its `after` column names, else of the record above. `&` is the next day
//!   (the next working day with a `wd` amount); `+AMOUNT` is a gap after that, `-AMOUNT` an
//!   overlap. `&s`, `&s+AMOUNT`: from when what it waits for starts (start to start).
//!
//! Each such cell is worked out to a date, so everything that reads the table (filters, sorts,
//! sums, charts, every view) sees days; the cell remembers what was written (`Cell::linked`)
//! and the payload says so. A link that cannot be worked out (a loop, nothing above) keeps its
//! text and is warned about. The client's `schedule.ts` reads the same forms.

use super::dates::{parse_amount, shift, Amount, Unit};
use super::render::iso;
use super::table::{Cell, Found, Record, Table};
use super::types::{ColType, DateVal};

/// The indexes of the table's date columns.
fn date_columns(t: &Table) -> Vec<usize> {
    t.columns.iter().enumerate().filter(|(_, c)| c.ty == ColType::Date).map(|(i, _)| i).collect()
}

/// A link written in a date cell.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Link {
    /// `+3d` / `-1w`: from the record above (first date column) or the column before.
    Offset(i64, Amount),
    /// `&`, `&+4d`, `&-2d`: after what the record waits for.
    After(i64, Amount),
    /// `&s`, `&s+2d`: from when what the record waits for starts (start to start).
    WithStart(i64, Amount),
}

/// Reads a link: `+4wd`, `-3d`, `&`, `&+2d`, `& + 2wd` (spaces allowed).
pub fn parse_link(v: &str) -> Option<Link> {
    let t: String = v.chars().filter(|c| !c.is_whitespace()).collect();
    if let Some(rest) = t.strip_prefix("&s").or_else(|| t.strip_prefix("&S")) {
        if rest.is_empty() {
            return Some(Link::WithStart(1, Amount { n: 0, unit: Unit::Day }));
        }
        let (sign, a) = signed(rest)?;
        return Some(Link::WithStart(sign, a));
    }
    if let Some(rest) = t.strip_prefix('&') {
        if rest.is_empty() {
            return Some(Link::After(1, Amount { n: 0, unit: Unit::Day }));
        }
        let (sign, a) = signed(rest)?;
        return Some(Link::After(sign, a));
    }
    let (sign, a) = signed(&t)?;
    Some(Link::Offset(sign, a))
}

fn signed(s: &str) -> Option<(i64, Amount)> {
    let sign = match s.as_bytes().first() {
        Some(b'+') => 1,
        Some(b'-') => -1,
        _ => return None,
    };
    parse_amount(s.get(1..)?).map(|a| (sign, a))
}

/// Whether a column's name says it holds dates: `start`, `end`, `due`, `until` …
pub fn date_name(name: &str) -> bool {
    let n = name.trim().to_ascii_lowercase();
    matches!(
        n.as_str(),
        "start"
            | "starts"
            | "begin"
            | "from"
            | "end"
            | "ends"
            | "finish"
            | "to"
            | "until"
            | "due"
            | "deadline"
            | "date"
            | "when"
            | "day"
    ) || n.ends_with(" date")
        || n.ends_with(" on")
}

/// The column naming what a record waits for, as the client's `afterColumn`.
pub fn after_column(t: &Table) -> Option<usize> {
    t.columns.iter().position(|c| {
        let n = c.name.trim().to_ascii_lowercase();
        let n: String = n.split_whitespace().collect::<Vec<_>>().join(" ");
        matches!(
            n.as_str(),
            "after"
                | "depends"
                | "depends on"
                | "follows"
                | "blocked by"
                | "predecessor"
                | "predecessors"
                | "needs"
        )
    })
}

/// The column a record is known by, as the client's `titleColumn`.
pub fn title_column(t: &Table) -> usize {
    let named = t.columns.iter().position(|c| {
        matches!(
            c.name.trim().to_ascii_lowercase().as_str(),
            "title" | "name" | "task" | "step" | "item" | "what"
        )
    });
    named.or_else(|| t.columns.iter().position(|c| c.ty == ColType::Text)).unwrap_or(0)
}

/// Whether any date cell of the table holds a link.
pub fn has_links(t: &Table) -> bool {
    let dates = date_columns(t);
    !dates.is_empty()
        && t.records
            .iter()
            .any(|r| dates.iter().any(|&c| r.cells.get(c).is_some_and(|x| parse_link(&x.text).is_some())))
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum State {
    Todo,
    Working,
    Done(Option<i64>),
}

struct Solver<'a> {
    t: &'a Table,
    dates: Vec<usize>,
    links: Vec<Vec<Option<Link>>>,
    state: Vec<Vec<State>>,
    waits: Vec<Vec<usize>>,
    /// What each record waits for in another table (its `after` is a `choice(from …)`, D228):
    /// the start and the end of each, already worked out there.
    away: Vec<Vec<(Option<i64>, Option<i64>)>>,
    off: &'a [i64],
    why: Vec<Vec<Option<&'static str>>>,
}

impl Solver<'_> {
    /// How far record `r`'s date `k` is worked out (one that does not exist: done, with no day).
    fn state_at(&self, r: usize, k: usize) -> State {
        self.state.get(r).and_then(|s| s.get(k)).copied().unwrap_or(State::Done(None))
    }

    fn set_state(&mut self, r: usize, k: usize, v: State) {
        if let Some(x) = self.state.get_mut(r).and_then(|s| s.get_mut(k)) {
            *x = v;
        }
    }

    fn why_at(&self, r: usize, k: usize) -> Option<&'static str> {
        self.why.get(r).and_then(|w| w.get(k)).copied().flatten()
    }

    fn set_why(&mut self, r: usize, k: usize, v: Option<&'static str>) {
        if let Some(x) = self.why.get_mut(r).and_then(|w| w.get_mut(k)) {
            *x = v;
        }
    }

    fn link(&self, r: usize, k: usize) -> Option<Link> {
        self.links.get(r).and_then(|l| l.get(k)).copied().flatten()
    }

    /// Record `r`'s cell in its date column `k`.
    fn cell(&self, r: usize, k: usize) -> Option<&Cell> {
        let c = *self.dates.get(k)?;
        self.t.records.get(r)?.cells.get(c)
    }

    /// Whether record `r` has date `k`: written, or linked.
    fn has(&self, r: usize, k: usize) -> bool {
        self.link(r, k).is_some() || self.cell(r, k).is_some_and(|x| !x.text.trim().is_empty())
    }

    fn day_of(&mut self, r: usize, k: usize) -> Option<i64> {
        match self.state_at(r, k) {
            State::Done(v) => return v,
            State::Working => {
                self.set_why(r, k, Some("it waits for itself"));
                return None;
            }
            State::Todo => {}
        }
        self.set_state(r, k, State::Working);
        let v = match self.link(r, k) {
            None => self
                .cell(r, k)
                .and_then(|x| DateVal::parse(x.text.trim()))
                .map(|d| d.key.div_euclid(86_400_000)),
            Some(Link::Offset(sign, a)) => {
                let from = if k == 0 {
                    if r == 0 {
                        self.set_why(r, k, Some("there is no record above to count from"));
                        None
                    } else {
                        self.day_of(r - 1, 0)
                    }
                } else {
                    self.day_of(r, k - 1)
                };
                from.and_then(|d| shift(d, sign, a, self.off))
            }
            Some(Link::WithStart(sign, a)) => {
                let before = self.waits.get(r).cloned().unwrap_or_default();
                if before.is_empty() {
                    self.set_why(r, k, Some("there is no record above to follow"));
                }
                let away = self.away.get(r).cloned().unwrap_or_default();
                if !away.is_empty() {
                    self.set_why(r, k, None);
                }
                let mut start: Option<i64> = None;
                let mut ok = !before.is_empty() || !away.is_empty();
                for p in before {
                    match self.start_of(p) {
                        Some(s) => start = Some(start.map_or(s, |x: i64| x.max(s))),
                        None => ok = false,
                    }
                }
                for (s, _) in away {
                    match s {
                        Some(s) => start = Some(start.map_or(s, |x: i64| x.max(s))),
                        None => ok = false,
                    }
                }
                if ok {
                    start.and_then(|s| shift(s, sign, a, self.off))
                } else {
                    if self.why_at(r, k).is_none() {
                        self.set_why(r, k, Some("what it waits for has no date"));
                    }
                    None
                }
            }
            Some(Link::After(sign, a)) => {
                let before = self.waits.get(r).cloned().unwrap_or_default();
                if before.is_empty() {
                    self.set_why(r, k, Some("there is no record above to follow"));
                }
                let away = self.away.get(r).cloned().unwrap_or_default();
                if !away.is_empty() {
                    self.set_why(r, k, None);
                }
                let mut end: Option<i64> = None;
                let mut ok = !before.is_empty() || !away.is_empty();
                for p in before {
                    match self.end_of(p) {
                        Some(e) => end = Some(end.map_or(e, |x: i64| x.max(e))),
                        None => ok = false,
                    }
                }
                for (_, e) in away {
                    match e {
                        Some(e) => end = Some(end.map_or(e, |x: i64| x.max(e))),
                        None => ok = false,
                    }
                }
                if !ok {
                    if self.why_at(r, k).is_none() {
                        self.set_why(r, k, Some("what it waits for has no date"));
                    }
                    None
                } else {
                    end.and_then(|e| {
                        // The day after it ends (the working day after, counting working days).
                        let next = if a.unit == Unit::WorkDay {
                            shift(e, 1, Amount { n: 1, unit: Unit::WorkDay }, self.off)?
                        } else {
                            e + 1
                        };
                        shift(next, sign, a, self.off)
                    })
                }
            }
        };
        self.set_state(r, k, State::Done(v));
        v
    }

    /// The first date a record has (its start).
    fn start_of(&mut self, r: usize) -> Option<i64> {
        let k = (0..self.dates.len()).find(|&k| self.has(r, k))?;
        self.day_of(r, k)
    }

    /// The last date a record has (its end, else its start).
    fn end_of(&mut self, r: usize) -> Option<i64> {
        let k = (0..self.dates.len()).rev().find(|&k| self.has(r, k))?;
        self.day_of(r, k)
    }
}

/// Works out every link of `t` (see the module); returns the warnings for those that cannot be.
pub fn resolve(t: &mut Table, off: &[i64]) -> Vec<Found> {
    resolve_with(t, off, None)
}

/// The first and last dates of each record of `t`, by the value of its column `key`.
fn spans_of(t: &Table, key: usize, name: &str) -> Option<(Option<i64>, Option<i64>)> {
    let dates = date_columns(t);
    let r =
        t.records.iter().find(|r| r.cells.get(key).is_some_and(|x| x.text.trim().to_lowercase() == name))?;
    let days: Vec<i64> = dates
        .iter()
        .filter_map(|&c| {
            r.cells.get(c).and_then(|x| DateVal::parse(x.text.trim())).map(|d| d.key.div_euclid(86_400_000))
        })
        .collect();
    Some((days.first().copied(), days.last().copied()))
}

/// As `resolve`, with the table the `after` column's `choice(from …)` names (D228): a record
/// may wait for one of its records.
pub fn resolve_with(t: &mut Table, off: &[i64], other: Option<(&Table, usize)>) -> Vec<Found> {
    let dates = date_columns(t);
    if dates.is_empty() {
        return Vec::new();
    }
    let n = t.records.len();
    let links: Vec<Vec<Option<Link>>> = t
        .records
        .iter()
        .map(|r| dates.iter().map(|&c| r.cells.get(c).and_then(|x| parse_link(&x.text))).collect())
        .collect();
    // What each record waits for: the records its `after` cell names, else the one above.
    let title = title_column(t);
    let after = after_column(t);
    let names = |rec: &Record| -> Vec<String> {
        after
            .and_then(|a| rec.cells.get(a))
            .map(|x| {
                x.text
                    .split([',', ';', '|'])
                    .map(|s| s.trim().to_lowercase())
                    .filter(|s| !s.is_empty())
                    .collect()
            })
            .unwrap_or_default()
    };
    let waits: Vec<Vec<usize>> = t
        .records
        .iter()
        .enumerate()
        .map(|(r, rec)| {
            let named = names(rec);
            if named.is_empty() {
                return if r > 0 { vec![r - 1] } else { Vec::new() };
            }
            // With another table to look in, the names are its records, not these.
            if other.is_some() {
                return Vec::new();
            }
            named
                .iter()
                .filter_map(|name| {
                    t.records
                        .iter()
                        .enumerate()
                        .find(|(o, peer)| {
                            *o != r
                                && peer
                                    .cells
                                    .get(title)
                                    .is_some_and(|x| x.text.trim().to_lowercase() == *name)
                        })
                        .map(|(o, _)| o)
                })
                .collect()
        })
        .collect();
    let away: Vec<Vec<(Option<i64>, Option<i64>)>> = t
        .records
        .iter()
        .map(|rec| {
            let Some((o, key)) = other else { return Vec::new() };
            names(rec).iter().filter_map(|name| spans_of(o, key, name)).collect()
        })
        .collect();
    let k = dates.len();
    let mut s = Solver {
        t,
        dates: dates.clone(),
        links,
        state: vec![vec![State::Todo; k]; n],
        waits,
        away,
        off,
        why: vec![vec![None; k]; n],
    };
    let mut days: Vec<Vec<Option<Option<i64>>>> = vec![vec![None; k]; n];
    for (r, row) in days.iter_mut().enumerate() {
        for (j, day) in row.iter_mut().enumerate() {
            if s.link(r, j).is_some() {
                *day = Some(s.day_of(r, j));
            }
        }
    }
    let why = s.why;
    let mut out = Vec::new();
    for (r, (rec, row)) in t.records.iter_mut().zip(&days).enumerate() {
        for (j, (&c, day)) in dates.iter().zip(row).enumerate() {
            let Some(day) = *day else { continue };
            let Some(cell) = rec.cells.get_mut(c) else { continue };
            let raw = cell.text.trim().to_string();
            match day {
                Some(d) => {
                    cell.text = iso(d);
                    cell.bad = false;
                    cell.linked = Some(raw);
                }
                None => {
                    cell.bad = true;
                    let reason = why
                        .get(r)
                        .and_then(|w| w.get(j))
                        .copied()
                        .flatten()
                        .unwrap_or("what it counts from has no date");
                    let column = t.columns.get(c).map_or("", |x| x.name.as_str());
                    out.push(Found::warn(
                        cell.at,
                        format!("cannot work out '{raw}': {reason} (column '{column}')"),
                    ));
                }
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn links() {
        assert_eq!(parse_link("+4wd"), Some(Link::Offset(1, Amount { n: 4, unit: Unit::WorkDay })));
        assert_eq!(parse_link("-1w"), Some(Link::Offset(-1, Amount { n: 1, unit: Unit::Week })));
        assert_eq!(parse_link("&"), Some(Link::After(1, Amount { n: 0, unit: Unit::Day })));
        assert_eq!(parse_link("& + 2d"), Some(Link::After(1, Amount { n: 2, unit: Unit::Day })));
        assert_eq!(parse_link("&-1"), Some(Link::After(-1, Amount { n: 1, unit: Unit::Day })));
        assert_eq!(parse_link("4wd"), None);
        assert_eq!(parse_link("2026-01-01"), None);
        assert_eq!(parse_link("&x"), None);
        assert_eq!(parse_link("&s"), Some(Link::WithStart(1, Amount { n: 0, unit: Unit::Day })));
        assert_eq!(parse_link("&s+2wd"), Some(Link::WithStart(1, Amount { n: 2, unit: Unit::WorkDay })));
    }
}
