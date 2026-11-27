//! Highlights on a page (D259): `when left < 0 -> red`, `when total > 1000 -> bold in total`.
//! The client reads a view's rules and colours, bolds, fades, strikes or marks its records; the
//! static output does the same for the rules it can read here, so a printed page shows the
//! red row too. A rule it cannot read (a column of a linked table, a word it does not know) is
//! left out quietly: the client says why.

use super::filter::{eval, Expr};
use super::table::{Record, Table};
use super::types::DateVal;
use selfscribe_core::render::html::push_escaped_attr;

/// The colour words a rule takes, as the client has them (`rule-words.ts`).
const COLOR_WORDS: &[(&str, &str)] = &[
    ("red", "#e5484d"),
    ("orange", "#f76b15"),
    ("amber", "#ffb224"),
    ("yellow", "#f5d90a"),
    ("lime", "#99d52a"),
    ("green", "#30a46c"),
    ("teal", "#12a594"),
    ("cyan", "#05a2c2"),
    ("blue", "#0090ff"),
    ("indigo", "#3e63dd"),
    ("purple", "#8e4ec6"),
    ("pink", "#d6409f"),
    ("brown", "#ad7f58"),
    ("gray", "#8b8d98"),
    ("grey", "#8b8d98"),
    ("black", "#1c2024"),
];

/// What a rule gives a record or a cell.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Look {
    pub color: Option<String>,
    pub bold: bool,
    pub faded: bool,
    pub strike: bool,
    pub mark: bool,
}

impl Look {
    fn add(&mut self, other: &Look) {
        if other.color.is_some() {
            self.color.clone_from(&other.color);
        }
        self.bold |= other.bold;
        self.faded |= other.faded;
        self.strike |= other.strike;
        self.mark |= other.mark;
    }

    /// The classes and the colour this look puts on an element, as ` class="…" style="…"`
    /// after `base` classes (none when it gives nothing).
    pub fn attrs(&self, out: &mut String, base: &str) {
        let mut classes: Vec<&str> = base.split_whitespace().collect();
        if self.color.is_some() {
            classes.push("self-look");
        }
        for (on, class) in
            [(self.bold, "self-is-bold"), (self.faded, "self-is-faded"), (self.strike, "self-is-strike")]
        {
            if on {
                classes.push(class);
            }
        }
        if !classes.is_empty() {
            out.push_str(" class=\"");
            out.push_str(&classes.join(" "));
            out.push('"');
        }
        if let Some(c) = &self.color {
            out.push_str(" style=\"--self-look:");
            push_escaped_attr(out, c);
            out.push('"');
        }
    }
}

/// One rule read: its test, what it gives, and the column it is for (`in COLUMN`).
pub struct Rule {
    test: Expr,
    look: Look,
    cell: Option<usize>,
}

/// The rules of a view that read against `t`.
pub fn read(texts: &[String], t: &Table) -> Vec<Rule> {
    texts.iter().filter_map(|text| rule(text, t)).collect()
}

fn rule(written: &str, t: &Table) -> Option<Rule> {
    let text = written.trim_end();
    let text = text.strip_suffix(',').unwrap_or(text).trim_end();
    let arrow = text.rfind("->")?;
    let test = text.get(..arrow)?.trim();
    if test.is_empty() {
        return None;
    }
    let words: Vec<&str> = text.get(arrow + 2..)?.split_whitespace().collect();
    let mut look = Look::default();
    let mut cell = None;
    let mut i = 0;
    while let Some(w) = words.get(i) {
        let low = w.to_lowercase();
        match low.as_str() {
            "in" => {
                let name = words.get(i + 1)?;
                cell = Some(t.columns.iter().position(|c| c.name.eq_ignore_ascii_case(name))?);
                i += 1;
            }
            "bold" => look.bold = true,
            "faded" => look.faded = true,
            "strike" => look.strike = true,
            "mark" => look.mark = true,
            _ => {
                let named = COLOR_WORDS.iter().find(|(k, _)| *k == low).map(|(_, v)| (*v).to_string());
                look.color = Some(named.or_else(|| hex(w).then(|| (*w).to_string()))?);
            }
        }
        i += 1;
    }
    if look == Look::default() {
        return None;
    }
    let test = super::table::when_test(t, &plain_words(test)).ok()?;
    Some(Rule { test, look, cell })
}

/// `#abc` or `#aabbcc`.
fn hex(w: &str) -> bool {
    w.strip_prefix('#')
        .is_some_and(|h| (h.len() == 3 || h.len() == 6) && h.bytes().all(|b| b.is_ascii_hexdigit()))
}

/// `is`, `is not`, `is empty` and `is not empty` as the filter language writes them:
/// `owner is empty` is `not owner`, `a is not b` is `a != b`.
fn plain_words(text: &str) -> String {
    // Words with the spaces between them; a quoted name is one word.
    let mut parts: Vec<String> = Vec::new();
    let mut rest = text.trim();
    while !rest.is_empty() {
        let end = if rest.starts_with('"') {
            rest.get(1..).and_then(|r| r.find('"')).map_or(rest.len(), |k| k + 2)
        } else {
            rest.find(char::is_whitespace).unwrap_or(rest.len())
        };
        parts.push(rest.get(..end).unwrap_or(rest).to_string());
        rest = rest.get(end..).unwrap_or("").trim_start();
    }
    let is = |k: usize, w: &str| parts.get(k).is_some_and(|p| p.eq_ignore_ascii_case(w));
    let name = |k: usize| {
        parts.get(k).is_some_and(|p| {
            (p.starts_with('"') && p.ends_with('"') && p.len() >= 2)
                || (!p.is_empty() && p.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '.'))
        })
    };
    let mut out: Vec<String> = Vec::new();
    let mut k = 0;
    while k < parts.len() {
        if name(k) && is(k + 1, "is") && is(k + 2, "not") && is(k + 3, "empty") {
            out.push(parts.get(k).cloned().unwrap_or_default());
            k += 4;
        } else if name(k) && is(k + 1, "is") && is(k + 2, "empty") {
            out.push(format!("not {}", parts.get(k).cloned().unwrap_or_default()));
            k += 3;
        } else if k > 0 && is(k, "is") && is(k + 1, "not") && k + 2 < parts.len() {
            out.push("!=".into());
            k += 2;
        } else if k > 0 && is(k, "is") && k + 1 < parts.len() {
            out.push("=".into());
            k += 1;
        } else {
            out.push(parts.get(k).cloned().unwrap_or_default());
            k += 1;
        }
    }
    out.join(" ")
}

/// What the rules make of record `r`, or of its cell in column `cell`: the later rule wins where
/// two say the same.
pub fn look_of(
    rules: &[Rule],
    r: &Record,
    t: &Table,
    today: Option<DateVal>,
    off: &[i64],
    cell: Option<usize>,
) -> Look {
    let mut out = Look::default();
    for rule in rules.iter().filter(|x| x.cell == cell) {
        if eval(&rule.test, r, t, today, off) {
            out.add(&rule.look);
        }
    }
    out
}

/// Whether some rule is for column `c` alone.
pub fn has_cell_rule(rules: &[Rule], c: usize) -> bool {
    rules.iter().any(|r| r.cell == Some(c))
}

/// The small mark a rule puts before a record's title.
pub const MARK: &str = "<span class=\"self-mark\" role=\"img\" aria-label=\"Marked by a highlight\">!</span>";

#[cfg(test)]
mod tests {
    use super::plain_words;

    #[test]
    fn plain_words_become_the_filter_language() {
        assert_eq!(plain_words("owner is empty"), "not owner");
        assert_eq!(plain_words("owner is not empty and n > 2"), "owner and n > 2");
        assert_eq!(plain_words("status is not done"), "status != done");
        assert_eq!(plain_words("status is done"), "status = done");
        assert_eq!(plain_words("\"still to pay\" is empty"), "not \"still to pay\"");
        assert_eq!(plain_words("left < 0"), "left < 0");
    }
}
