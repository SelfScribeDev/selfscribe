//! Column types, typed cell values, exact decimals and ISO 8601 dates (D80).

use std::cmp::Ordering;

/// A column's type (D80).
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum ColType {
    Text,
    Number,
    Date,
    Bool,
    Choice(Vec<String>),
    List,
    Url,
    /// Stars from 0 to the maximum (`rating`, `rating(10)`), stored as a whole number (D109).
    Rating(u8),
    /// A yes/no value drawn as a switch (`toggle`, D109).
    Toggle,
    /// Free text with suggestions: these values and the column's own (`suggest(a|b)`, D109).
    Suggest(Vec<String>),
    /// A signature drawn on a form's pad, kept as pen lines and the date (`signature`, D258).
    Signature,
}

impl ColType {
    /// The name used in the payload (D82).
    pub fn name(&self) -> &'static str {
        match self {
            ColType::Text => "text",
            ColType::Number => "number",
            ColType::Date => "date",
            ColType::Bool => "bool",
            ColType::Choice(_) => "choice",
            ColType::List => "list",
            ColType::Url => "url",
            ColType::Rating(_) => "rating",
            ColType::Toggle => "toggle",
            ColType::Suggest(_) => "suggest",
            ColType::Signature => "signature",
        }
    }

    /// Yes/no columns (`bool`, and `toggle`, drawn as a switch).
    pub fn is_bool(&self) -> bool {
        matches!(self, ColType::Bool | ColType::Toggle)
    }

    /// Parses a type written in a header (`number`, `choice(a|b)`).
    pub fn parse(s: &str) -> Option<ColType> {
        let s = s.trim();
        match s {
            "text" => return Some(ColType::Text),
            "number" => return Some(ColType::Number),
            "date" => return Some(ColType::Date),
            "bool" => return Some(ColType::Bool),
            "list" => return Some(ColType::List),
            "url" => return Some(ColType::Url),
            "toggle" => return Some(ColType::Toggle),
            "rating" | "stars" => return Some(ColType::Rating(5)),
            "suggest" => return Some(ColType::Suggest(Vec::new())),
            "signature" => return Some(ColType::Signature),
            _ => {}
        }
        for word in ["rating(", "stars("] {
            if let Some(n) = s.strip_prefix(word).and_then(|r| r.strip_suffix(')')) {
                return n.trim().parse::<u8>().ok().filter(|n| (1..=10).contains(n)).map(ColType::Rating);
            }
        }
        if let Some(inner) = s.strip_prefix("suggest(").and_then(|r| r.strip_suffix(')')) {
            let values: Vec<String> =
                inner.split('|').map(|v| v.trim().to_string()).filter(|v| !v.is_empty()).collect();
            return Some(ColType::Suggest(values));
        }
        let inner = s.strip_prefix("choice(")?.strip_suffix(')')?;
        let values: Vec<String> =
            inner.split('|').map(|v| v.trim().to_string()).filter(|v| !v.is_empty()).collect();
        if values.is_empty() {
            None
        } else {
            Some(ColType::Choice(values))
        }
    }

    /// True when a non-empty, trimmed cell fits this type.
    pub fn accepts(&self, v: &str) -> bool {
        match self {
            ColType::Text | ColType::List | ColType::Suggest(_) => true,
            ColType::Number => Dec::parse(v).is_some(),
            // A link to other dates (`+4wd`, `&+2d`, D225) is worked out to one.
            ColType::Date => DateVal::parse(v).is_some() || super::schedule::parse_link(v).is_some(),
            ColType::Bool | ColType::Toggle => parse_bool(v).is_some(),
            ColType::Rating(max) => rating_of(v).is_some_and(|n| n <= u32::from(*max)),
            ColType::Choice(values) => values.iter().any(|c| c == v),
            ColType::Url => url_ok(v),
            ColType::Signature => super::sign::is_signature(v),
        }
    }

    /// The bad-cell warning for value `v` in column `col` (D80), if this type has one.
    pub fn bad_message(&self, v: &str, col: &str) -> String {
        match self {
            ColType::Number => format!("'{v}' is not a number (column '{col}')"),
            ColType::Date => format!("'{v}' is not a date (column '{col}')"),
            ColType::Bool | ColType::Toggle => format!("'{v}' is not yes or no (column '{col}')"),
            ColType::Rating(max) => format!("'{v}' is not a rating from 0 to {max} (column '{col}')"),
            ColType::Choice(values) => format!("'{v}' is not one of {} (column '{col}')", values.join(", ")),
            ColType::Url => format!("unsafe url '{v}' (column '{col}')"),
            ColType::Signature => format!("'{v:.40}' is not a signature (column '{col}')"),
            ColType::Text | ColType::List | ColType::Suggest(_) => String::new(),
        }
    }
}

/// A rating cell's stars: a whole number (`4`), or stars written out (`★★★★`, `****`).
pub fn rating_of(v: &str) -> Option<u32> {
    let v = v.trim();
    if !v.is_empty() && v.chars().all(|c| c == '★' || c == '*') {
        return u32::try_from(v.chars().count()).ok();
    }
    v.parse::<u32>().ok()
}

/// What a column must hold and what happens by itself (D153), written after its type:
/// `email:text required unique`, `status:choice(todo|done) default todo`,
/// `finished:date when status = done then today else ''`.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Rules {
    /// An empty cell is a problem, and a view does not save one.
    pub required: bool,
    /// Two records with the same value are a problem.
    pub unique: bool,
    /// Views show the column and do not change it (triggers and defaults still fill it).
    pub readonly: bool,
    /// Left out of a view unless its `columns` names it.
    pub hidden: bool,
    /// What a new record starts with, as it would be typed (`today`, `2w`, `todo`).
    pub default: Option<String>,
    /// Sets the cell when a change makes a test true (and, with `else`, when it stops being).
    pub when: Option<When>,
    /// A line under the field in a form (D170): `help 'As on the invoice'`.
    pub help: Option<String>,
    /// What an empty field shows, greyed (D170): `placeholder 'Jane Doe'`.
    pub placeholder: Option<String>,
    /// A form shows the field only while this test holds (D174): `if country = UK`.
    pub only: Option<String>,
    /// What an empty cell holds (D175): `price:number follows item.price`. A value typed
    /// takes its place; emptied again, the cell follows once more.
    pub follows: Option<String>,
    /// Starts a record in another table when a change makes a test true (D176):
    /// `on status = won add tasks`. The test, then the table's name.
    pub starts: Option<(String, String)>,
    /// The people who change the column's cells (D178): `editors ana|tom`. Empty: anyone.
    pub editors: Vec<String>,
    /// The least and the most a cell may hold (D179): a number, a date, or for text a count
    /// of characters. `min 1`, `max 100`.
    pub min: Option<String>,
    pub max: Option<String>,
    /// The shape a cell's text must have (D179): `pattern AA-9999` (`A` a letter, `9` a
    /// digit, `*` any one character, anything else itself).
    pub pattern: Option<String>,
    /// `warn` (D209): a value outside `min`, `max` or `pattern` is written and marked,
    /// not refused.
    pub warn: bool,
    /// What could not be read, in words.
    pub errors: Vec<String>,
    /// Where the header field starts, and whether it is in the document (a `from` block's
    /// header) rather than in the text read.
    pub at: usize,
    pub doc: bool,
}

/// `when TEST then VALUE [else VALUE]` (D153): the test is a filter's (D81).
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct When {
    pub test: String,
    pub then: String,
    pub otherwise: Option<String>,
}

impl Rules {
    /// True when the header wrote any rule.
    pub fn any(&self) -> bool {
        self.required
            || self.unique
            || self.readonly
            || self.hidden
            || self.default.is_some()
            || self.when.is_some()
            || self.help.is_some()
            || self.placeholder.is_some()
            || self.only.is_some()
            || self.follows.is_some()
            || self.starts.is_some()
            || !self.editors.is_empty()
            || self.min.is_some()
            || self.max.is_some()
            || self.pattern.is_some()
            || self.warn
    }
}

/// The words that start a rule.
pub(super) const RULE_WORDS: &[&str] = &[
    "required",
    "unique",
    "readonly",
    "hidden",
    "default",
    "when",
    "help",
    "placeholder",
    "if",
    "follows",
    "on",
    "editors",
    "min",
    "max",
    "pattern",
    "warn",
];

impl Rules {
    /// Keeps the rules a calculated column can have (D270): `hidden`, `readonly`, `help` and
    /// `if`, which say how it shows. The others are about what is typed in a cell, and nothing
    /// is typed in a calculated one: each is taken off, with a message saying so.
    pub fn for_calculated(&mut self, column: &str) -> Vec<String> {
        let typed = [
            (self.required, "required"),
            (self.unique, "unique"),
            (self.default.is_some(), "default"),
            (self.when.is_some(), "when"),
            (self.placeholder.is_some(), "placeholder"),
            (self.follows.is_some(), "follows"),
            (self.starts.is_some(), "on"),
            (!self.editors.is_empty(), "editors"),
            (self.min.is_some(), "min"),
            (self.max.is_some(), "max"),
            (self.pattern.is_some(), "pattern"),
            (self.warn, "warn"),
        ];
        let out: Vec<String> = typed
            .iter()
            .filter(|(on, _)| *on)
            .map(|(_, word)| format!("'{word}' does not apply to a calculated column, which nothing is typed in (column '{column}')"))
            .collect();
        *self = Rules {
            hidden: self.hidden,
            readonly: self.readonly,
            help: self.help.take(),
            only: self.only.take(),
            errors: std::mem::take(&mut self.errors),
            at: self.at,
            doc: self.doc,
            ..Rules::default()
        };
        out
    }
}

impl Rules {
    /// Why `v` (not empty) breaks the column's `min`, `max` or `pattern` (D179), or `None`.
    pub fn breaks(&self, ty: &ColType, v: &str) -> Option<String> {
        let v = v.trim();
        for (limit, low) in [(self.min.as_deref(), true), (self.max.as_deref(), false)] {
            let Some(limit) = limit else { continue };
            let order = match ty {
                ColType::Number | ColType::Rating(_) => {
                    Dec::parse(v).zip(Dec::parse(limit)).map(|(a, b)| a.cmp(&b))
                }
                ColType::Date => DateVal::parse(v).zip(DateVal::parse(limit)).map(|(a, b)| a.key.cmp(&b.key)),
                _ => limit.parse::<usize>().ok().map(|n| v.chars().count().cmp(&n)),
            };
            let text = !matches!(ty, ColType::Number | ColType::Rating(_) | ColType::Date);
            match (order, low) {
                (Some(std::cmp::Ordering::Less), true) if text => {
                    return Some(format!("'{v}' is shorter than {limit} characters"))
                }
                (Some(std::cmp::Ordering::Less), true) => return Some(format!("'{v}' is less than {limit}")),
                (Some(std::cmp::Ordering::Greater), false) if text => {
                    return Some(format!("'{v}' is longer than {limit} characters"))
                }
                (Some(std::cmp::Ordering::Greater), false) => {
                    return Some(format!("'{v}' is more than {limit}"))
                }
                _ => {}
            }
        }
        if let Some(p) = &self.pattern {
            let fits = v.chars().count() == p.chars().count()
                && v.chars().zip(p.chars()).all(|(c, m)| match m {
                    'A' => c.is_alphabetic(),
                    '9' => c.is_ascii_digit(),
                    '*' => true,
                    _ => c == m,
                });
            if !fits {
                return Some(format!("'{v}' does not fit the pattern {p}"));
            }
        }
        None
    }
}

/// A rule value as written: text, or text in single quotes (`''` is the empty value).
fn rule_value(words: &[&str]) -> String {
    let s = words.join(" ");
    match s.strip_prefix('\'').and_then(|r| r.strip_suffix('\'')) {
        Some(inner) => inner.replace("''", "'"),
        None => s,
    }
}

/// Reads the rules written after a type.
pub fn parse_rules(text: &str) -> Rules {
    let words: Vec<&str> = text.split_whitespace().collect();
    let mut r = Rules::default();
    let mut i = 0;
    // The words up to the next one in `stops`. Text in single quotes is taken whole, so a
    // rule word inside it is text (`help 'required for invoices'`).
    let take = |i: &mut usize, stops: &[&str]| -> Vec<&str> {
        let from = *i;
        if words.get(*i).is_some_and(|w| w.starts_with('\'')) {
            let mut quotes = 0;
            while let Some(w) = words.get(*i) {
                quotes += w.matches('\'').count();
                *i += 1;
                if quotes % 2 == 0 && w.ends_with('\'') {
                    break;
                }
            }
        } else {
            while words.get(*i).is_some_and(|w| !stops.contains(w)) {
                *i += 1;
            }
        }
        words.get(from..*i).unwrap_or(&[]).to_vec()
    };
    while let Some(&w) = words.get(i) {
        i += 1;
        match w {
            "required" => r.required = true,
            "unique" => r.unique = true,
            "readonly" => r.readonly = true,
            "hidden" => r.hidden = true,
            "warn" => r.warn = true,
            "default" => {
                let v = take(&mut i, RULE_WORDS);
                if v.is_empty() {
                    r.errors.push("'default' needs a value".into());
                } else {
                    r.default = Some(rule_value(&v));
                }
            }
            "on" => {
                let test = take(&mut i, &["add"]);
                let target = if words.get(i) == Some(&"add") { words.get(i + 1).copied() } else { None };
                match target.filter(|t| !test.is_empty() && !RULE_WORDS.contains(t)) {
                    Some(t) => {
                        i += 2;
                        r.starts = Some((test.join(" "), t.to_string()));
                    }
                    None => r.errors.push("'on' needs a test, then 'add TABLE'".into()),
                }
            }
            "min" | "max" | "pattern" => {
                let v = take(&mut i, RULE_WORDS);
                if v.is_empty() {
                    r.errors.push(format!("'{w}' needs a value"));
                } else {
                    let value = Some(rule_value(&v));
                    match w {
                        "min" => r.min = value,
                        "max" => r.max = value,
                        _ => r.pattern = value,
                    }
                }
            }
            "editors" => {
                let names: Vec<String> = take(&mut i, RULE_WORDS)
                    .join(" ")
                    .split('|')
                    .map(|n| n.trim().to_string())
                    .filter(|n| !n.is_empty())
                    .collect();
                if names.is_empty() {
                    r.errors.push("'editors' needs names: editors ana|tom".into());
                } else {
                    r.editors = names;
                }
            }
            "follows" => {
                let sum = take(&mut i, RULE_WORDS);
                if sum.is_empty() {
                    r.errors.push("'follows' needs a value: a column, or a sum such as item.price".into());
                } else {
                    r.follows = Some(sum.join(" "));
                }
            }
            "if" => {
                let test = take(&mut i, RULE_WORDS);
                if test.is_empty() {
                    r.errors.push("'if' needs a test".into());
                } else {
                    r.only = Some(test.join(" "));
                }
            }
            "help" | "placeholder" => {
                let v = take(&mut i, RULE_WORDS);
                if v.is_empty() {
                    r.errors.push(format!("'{w}' needs text"));
                } else if w == "help" {
                    r.help = Some(rule_value(&v));
                } else {
                    r.placeholder = Some(rule_value(&v));
                }
            }
            "when" => {
                let test = take(&mut i, &["then"]);
                if words.get(i) != Some(&"then") || test.is_empty() {
                    r.errors.push("'when' needs a test, then 'then VALUE'".into());
                    continue;
                }
                i += 1;
                let mut stops = RULE_WORDS.to_vec();
                stops.push("else");
                let then = take(&mut i, &stops);
                if then.is_empty() {
                    r.errors.push("'then' needs a value".into());
                    continue;
                }
                let mut otherwise = None;
                if words.get(i) == Some(&"else") {
                    i += 1;
                    let v = take(&mut i, RULE_WORDS);
                    if v.is_empty() {
                        r.errors.push("'else' needs a value".into());
                    } else {
                        otherwise = Some(rule_value(&v));
                    }
                }
                if r.when.is_some() {
                    r.errors.push("a column takes one 'when'".into());
                }
                r.when = Some(When { test: test.join(" "), then: rule_value(&then), otherwise });
            }
            other => r.errors.push(format!("unknown rule '{other}'")),
        }
    }
    r
}

/// The end of the type written at the start of `s`: a word, with its parentheses.
fn type_end(s: &str) -> usize {
    let word = s.find(|c: char| !c.is_ascii_lowercase()).unwrap_or(s.len());
    if s.get(word..).is_some_and(|r| r.starts_with('(')) {
        return s.get(word..).and_then(|r| r.find(')')).map_or(s.len(), |i| word + i + 1);
    }
    word
}

/// `NAME:TYPE RULES`: the name, the type and the rules, when a type is followed by words
/// (D153). Anything else is read as before (`NAME[:TYPE]`).
pub fn split_rules(field: &str) -> Option<(&str, &str, &str)> {
    for (i, _) in field.match_indices(':') {
        let rest = field.get(i + 1..)?.trim_start();
        let end = type_end(rest);
        let (ty, after) = (rest.get(..end)?, rest.get(end..)?);
        // Any word after a type is read as a rule (an unknown one is said to be), but not
        // the `=` of a calculated column.
        let first = after.split_whitespace().next();
        let spaced = after.starts_with([' ', '\t']);
        let word = first.is_some_and(|w| w.starts_with(|c: char| c.is_alphabetic()));
        if spaced && word && (lookup_type(ty).is_some() || ColType::parse(ty).is_some()) {
            return Some((field.get(..i)?, ty, after));
        }
    }
    None
}

/// What a header field says (D80): the column name, its type, and a bad type word.
#[derive(Debug, PartialEq, Eq)]
pub struct HeaderField {
    pub name: String,
    pub ty: Option<ColType>,
    /// `Some(word)` when the text after `:` looks like a type but is not one.
    pub unknown: Option<String>,
    /// `choice(from SOURCE)` and `suggest(from SOURCE)`: the source whose values it takes (D111).
    pub from: Option<String>,
    /// The rules written after the type (D153).
    pub rules: Rules,
}

/// `choice(from SOURCE)` or `suggest(from SOURCE)`: the type (its values filled in later) and
/// the source as written (D111).
fn lookup_type(s: &str) -> Option<(ColType, String)> {
    let (word, inner) = s.split_once('(')?;
    let inner = inner.strip_suffix(')')?.trim();
    let source = inner.strip_prefix("from ")?.trim();
    if source.is_empty() {
        return None;
    }
    let ty = match word.trim() {
        "choice" => ColType::Choice(Vec::new()),
        "suggest" => ColType::Suggest(Vec::new()),
        _ => return None,
    };
    Some((ty, source.to_string()))
}

/// Splits `NAME[:TYPE]`.
pub fn header_field(field: &str) -> HeaderField {
    let field = field.trim();
    // `NAME:TYPE RULES` (D153): the rules come off first.
    let (split, rules) = match split_rules(field) {
        Some((name, ty, rules)) => (Some((name, ty)), parse_rules(rules)),
        None => (field.rsplit_once(':'), Rules::default()),
    };
    if let Some((name, ty)) = split {
        let ty = ty.trim();
        if let Some((t, from)) = lookup_type(ty) {
            return HeaderField {
                name: name.trim().to_string(),
                ty: Some(t),
                unknown: None,
                from: Some(from),
                rules,
            };
        }
        if let Some(t) = ColType::parse(ty) {
            return HeaderField {
                name: name.trim().to_string(),
                ty: Some(t),
                unknown: None,
                from: None,
                rules,
            };
        }
        if looks_like_type(ty) {
            return HeaderField {
                name: name.trim().to_string(),
                ty: Some(ColType::Text),
                unknown: Some(ty.to_string()),
                from: None,
                rules,
            };
        }
    }
    HeaderField { name: field.to_string(), ty: None, unknown: None, from: None, rules }
}

/// A lower-case word, optionally followed by parentheses: `numbr`, `choice()`.
fn looks_like_type(s: &str) -> bool {
    let word_end = s.find('(').unwrap_or(s.len());
    let word = s.get(..word_end).unwrap_or("");
    let rest = s.get(word_end..).unwrap_or("");
    !word.is_empty()
        && word.chars().all(|c| c.is_ascii_lowercase())
        && (rest.is_empty() || rest.ends_with(')'))
}

/// `yes no true false y n x 1 0`, any case (D80).
pub fn parse_bool(v: &str) -> Option<bool> {
    match v.trim().to_ascii_lowercase().as_str() {
        "yes" | "true" | "y" | "x" | "1" => Some(true),
        "no" | "false" | "n" | "0" => Some(false),
        _ => None,
    }
}

/// The strict yes/no words used for inference.
pub fn strict_bool(v: &str) -> bool {
    matches!(v.trim().to_ascii_lowercase().as_str(), "yes" | "no" | "true" | "false")
}

/// A URL that passes D43 on `a href`.
pub fn url_ok(v: &str) -> bool {
    selfscribe_core::safety::url_allowed("href", "a", v.trim())
}

/// The items of a list cell: split on `,`, trimmed, empties dropped.
pub fn list_items(v: &str) -> Vec<&str> {
    v.split(',').map(str::trim).filter(|s| !s.is_empty()).collect()
}

/// Largest integer part and scale of a number (D80): 15 digits each.
const MAX_DIGITS: u32 = 15;

/// An exact decimal `m / 10^s`.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Dec {
    pub m: i128,
    pub s: u32,
}

fn pow10(n: u32) -> i128 {
    10i128.checked_pow(n).unwrap_or(i128::MAX)
}

impl Dec {
    /// Parses `[+-]?(D+[.D*]|.D+)([eE][+-]?D+)?` within the D80 limits.
    pub fn parse(v: &str) -> Option<Dec> {
        let v = v.trim();
        let (neg, rest) = match v.as_bytes().first() {
            Some(b'-') => (true, v.get(1..)?),
            Some(b'+') => (false, v.get(1..)?),
            _ => (false, v),
        };
        let (mant, exp) = match rest.find(['e', 'E']) {
            Some(i) => (rest.get(..i)?, Some(rest.get(i + 1..)?)),
            None => (rest, None),
        };
        let (int, frac) = match mant.split_once('.') {
            Some((a, b)) => (a, b),
            None => (mant, ""),
        };
        if int.is_empty() && frac.is_empty() {
            return None;
        }
        if !int.bytes().all(|b| b.is_ascii_digit()) || !frac.bytes().all(|b| b.is_ascii_digit()) {
            return None;
        }
        let exp: i64 = match exp {
            None => 0,
            Some(e) => {
                let digits = e.strip_prefix(['+', '-']).unwrap_or(e);
                if digits.is_empty() || !digits.bytes().all(|b| b.is_ascii_digit()) || digits.len() > 4 {
                    return None;
                }
                let n: i64 = digits.parse().ok()?;
                if e.starts_with('-') {
                    -n
                } else {
                    n
                }
            }
        };
        let mut scale = frac.len() as i64 - exp;
        let mut m: i128 = 0;
        let mut significant = 0u32;
        for b in int.bytes().chain(frac.bytes()) {
            if significant == 0 && b == b'0' {
                continue;
            }
            significant += 1;
            if significant > 38 {
                return None;
            }
            m = m * 10 + i128::from(b - b'0');
        }
        if scale < 0 {
            let up = u32::try_from(-scale).ok()?;
            if up > 2 * MAX_DIGITS {
                return None;
            }
            m = m.checked_mul(pow10(up))?;
            scale = 0;
        }
        if scale > i64::from(MAX_DIGITS) {
            return None;
        }
        let s = scale as u32;
        if m / pow10(s) >= pow10(MAX_DIGITS) {
            return None;
        }
        Some(Dec { m: if neg { -m } else { m }, s })
    }

    /// The mantissa at scale `s` (s ≥ self.s).
    fn at(self, s: u32) -> i128 {
        self.m.saturating_mul(pow10(s.saturating_sub(self.s)))
    }

    /// Writes the value with exactly `self.s` decimals.
    pub fn to_text(self) -> String {
        let neg = self.m < 0;
        let digits = self.m.unsigned_abs().to_string();
        let s = self.s as usize;
        let padded =
            if digits.len() <= s { format!("{}{digits}", "0".repeat(s + 1 - digits.len())) } else { digits };
        let split = padded.len() - s;
        let int = padded.get(..split).unwrap_or("0");
        let frac = padded.get(split..).unwrap_or("");
        let sign = if neg && self.m != 0 { "-" } else { "" };
        if frac.is_empty() {
            format!("{sign}{int}")
        } else {
            format!("{sign}{int}.{frac}")
        }
    }

    /// The exact sum, at the largest scale of its terms (D82).
    pub fn sum(values: &[Dec]) -> Dec {
        let s = values.iter().map(|d| d.s).max().unwrap_or(0);
        let m = values.iter().fold(0i128, |acc, d| acc.saturating_add(d.at(s)));
        Dec { m, s }
    }

    /// The average rounded half away from zero to two more decimals than the terms, trailing
    /// zeros dropped down to the terms' scale (D82). `None` for no values.
    pub fn avg(values: &[Dec]) -> Option<Dec> {
        if values.is_empty() {
            return None;
        }
        let total = Dec::sum(values);
        let n = values.len() as i128;
        let num = total.m.saturating_mul(100);
        let mut q = num / n;
        let r = num % n;
        if r.unsigned_abs() * 2 >= n.unsigned_abs() {
            q += if num < 0 { -1 } else { 1 };
        }
        let mut d = Dec { m: q, s: total.s + 2 };
        while d.s > total.s && d.m % 10 == 0 {
            d.m /= 10;
            d.s -= 1;
        }
        Some(d)
    }
}

impl Ord for Dec {
    fn cmp(&self, other: &Self) -> Ordering {
        let s = self.s.max(other.s);
        self.at(s).cmp(&other.at(s))
    }
}

impl PartialOrd for Dec {
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        Some(self.cmp(other))
    }
}

/// A parsed ISO 8601 date or timestamp (D80).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct DateVal {
    /// Milliseconds since 1970-01-01T00:00Z (a date is its day at 00:00 UTC).
    pub key: i64,
    /// The date as written.
    pub ymd: (i32, u32, u32),
    pub has_time: bool,
}

/// Days since 1970-01-01 of a proleptic Gregorian date.
pub fn days_from_civil(y: i32, m: u32, d: u32) -> i64 {
    let y = i64::from(y) - i64::from(m <= 2);
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let m = i64::from(m);
    let doy = (153 * (if m > 2 { m - 3 } else { m + 9 }) + 2) / 5 + i64::from(d) - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

/// Days in month `m` of year `y`.
pub fn days_in_month(y: i32, m: u32) -> u32 {
    match m {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 if (y % 4 == 0 && y % 100 != 0) || y % 400 == 0 => 29,
        2 => 28,
        _ => 0,
    }
}

fn digits(s: &str, n: usize) -> Option<u32> {
    if s.len() == n && s.bytes().all(|b| b.is_ascii_digit()) {
        s.parse().ok()
    } else {
        None
    }
}

impl DateVal {
    /// Parses `YYYY-MM-DD[(T| )HH:MM[:SS[.F+]][Z|±HH:MM]]`.
    pub fn parse(v: &str) -> Option<DateVal> {
        let v = v.trim();
        let y = digits(v.get(0..4)?, 4)?;
        if v.get(4..5)? != "-" || v.get(7..8)? != "-" {
            return None;
        }
        let m = digits(v.get(5..7)?, 2)?;
        let d = digits(v.get(8..10)?, 2)?;
        let y = i32::try_from(y).ok()?;
        if !(1..=12).contains(&m) || d == 0 || d > days_in_month(y, m) {
            return None;
        }
        let days = days_from_civil(y, m, d);
        let rest = v.get(10..)?;
        if rest.is_empty() {
            return Some(DateVal { key: days * 86_400_000, ymd: (y, m, d), has_time: false });
        }
        let t = rest.strip_prefix('T').or_else(|| rest.strip_prefix(' '))?;
        let hh = digits(t.get(0..2)?, 2)?;
        if t.get(2..3)? != ":" {
            return None;
        }
        let mm = digits(t.get(3..5)?, 2)?;
        if hh > 23 || mm > 59 {
            return None;
        }
        let mut rest = t.get(5..)?;
        let mut ss = 0;
        let mut ms = 0;
        if let Some(r) = rest.strip_prefix(':') {
            ss = digits(r.get(0..2)?, 2)?;
            if ss > 59 {
                return None;
            }
            rest = r.get(2..)?;
            if let Some(r) = rest.strip_prefix('.') {
                let n = r.bytes().take_while(u8::is_ascii_digit).count();
                if n == 0 {
                    return None;
                }
                let frac = r.get(..n)?;
                let three = format!("{:0<3}", frac.get(..n.min(3))?);
                ms = three.parse().ok()?;
                rest = r.get(n..)?;
            }
        }
        let offset_min: i64 = if rest.is_empty() || rest == "Z" {
            0
        } else {
            let sign = match rest.as_bytes().first() {
                Some(b'+') => 1,
                Some(b'-') => -1,
                _ => return None,
            };
            if rest.len() != 6 || rest.get(3..4)? != ":" {
                return None;
            }
            let oh = digits(rest.get(1..3)?, 2)?;
            let om = digits(rest.get(4..6)?, 2)?;
            if oh > 23 || om > 59 {
                return None;
            }
            sign * i64::from(oh * 60 + om)
        };
        let secs = days * 86_400 + i64::from(hh * 3600 + mm * 60 + ss) - offset_min * 60;
        Some(DateVal { key: secs * 1000 + i64::from(ms), ymd: (y, m, d), has_time: true })
    }
}

/// The key a text cell sorts by: lower case, then as written (D80).
pub fn text_cmp(a: &str, b: &str) -> Ordering {
    a.to_lowercase().cmp(&b.to_lowercase()).then_with(|| a.cmp(b))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn header_fields() {
        assert_eq!(header_field(" due:date ").ty, Some(ColType::Date));
        assert_eq!(header_field("s:choice(a | b)").ty, Some(ColType::Choice(vec!["a".into(), "b".into()])));
        let f = header_field("x:numbr");
        assert_eq!((f.name.as_str(), f.unknown.as_deref()), ("x", Some("numbr")));
        assert_eq!(header_field("x:choice()").unknown.as_deref(), Some("choice()"));
        let f = header_field("Time: Start");
        assert_eq!((f.name.as_str(), f.ty, f.unknown), ("Time: Start", None, None));
        assert_eq!(header_field("plain").name, "plain");
        let f = header_field("client:choice(from clients.name)");
        assert_eq!((f.ty, f.from.as_deref()), (Some(ColType::Choice(Vec::new())), Some("clients.name")));
        assert_eq!(header_field("x:suggest( from data/a.csv )").from.as_deref(), Some("data/a.csv"));
    }

    #[test]
    fn decimals_format() {
        assert_eq!(Dec::parse("-0.05").map(Dec::to_text).as_deref(), Some("-0.05"));
        assert_eq!(Dec::parse("1e3").map(Dec::to_text).as_deref(), Some("1000"));
        assert_eq!(Dec::parse("0").map(Dec::to_text).as_deref(), Some("0"));
    }
}
