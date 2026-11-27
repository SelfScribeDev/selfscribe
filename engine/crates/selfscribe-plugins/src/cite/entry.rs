//! References: names, in-text labels and the APA-like entry (D88).

use super::bib::flatten;
use selfscribe_core::render::html::{push_escaped_attr, push_escaped_text};

/// One reference, from a BibTeX entry or a record. Values are raw: BibTeX keeps inner braces,
/// so names and titles are flattened when shown.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Reference {
    pub key: String,
    /// Lower-case field names and raw values.
    pub fields: Vec<(String, String)>,
    /// Records separate authors with `;` too.
    pub records: bool,
}

/// A person's name: family and given parts, flattened.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Name {
    pub family: String,
    pub given: String,
}

/// Splits `s` at `sep` outside braces.
fn split_top<'s>(s: &'s str, sep: &str) -> Vec<&'s str> {
    let mut out = Vec::new();
    let mut depth = 0i32;
    let mut start = 0;
    let mut i = 0;
    let b = s.as_bytes();
    while i < b.len() {
        match b.get(i) {
            Some(b'{') => depth += 1,
            Some(b'}') => depth -= 1,
            _ => {}
        }
        if depth == 0 && s.get(i..).is_some_and(|r| r.starts_with(sep)) {
            out.push(s.get(start..i).unwrap_or(""));
            i += sep.len();
            start = i;
            continue;
        }
        i += 1;
    }
    out.push(s.get(start..).unwrap_or(""));
    out
}

/// Words of `s` outside braces (a braced group is one word).
fn words_top(s: &str) -> Vec<&str> {
    let mut out = Vec::new();
    let mut depth = 0i32;
    let mut start: Option<usize> = None;
    for (i, c) in s.char_indices() {
        match c {
            '{' => depth += 1,
            '}' => depth -= 1,
            _ => {}
        }
        if c.is_whitespace() && depth == 0 {
            if let Some(st) = start.take() {
                out.push(s.get(st..i).unwrap_or(""));
            }
        } else if start.is_none() {
            start = Some(i);
        }
    }
    if let Some(st) = start {
        out.push(s.get(st..).unwrap_or(""));
    }
    out
}

fn parse_name(raw: &str) -> Name {
    let t = raw.trim();
    if t.starts_with('{') && t.ends_with('}') && split_top(t, "}").len() <= 2 && words_top(t).len() == 1 {
        return Name { family: flatten(t).trim().to_string(), given: String::new() };
    }
    let parts = split_top(t, ",");
    if parts.len() >= 2 {
        let family = flatten(parts.first().copied().unwrap_or("")).trim().to_string();
        let given = parts.get(1..).map(|p| p.join(",")).unwrap_or_default();
        return Name { family, given: flatten(&given).trim().to_string() };
    }
    let words = words_top(t);
    match words.split_last() {
        Some((last, rest)) => Name {
            family: flatten(last).trim().to_string(),
            given: flatten(&rest.join(" ")).trim().to_string(),
        },
        None => Name { family: String::new(), given: String::new() },
    }
}

/// Initials of given names: `Ada Augusta` is `A. A.`.
fn initials(given: &str) -> String {
    given
        .split_whitespace()
        .filter_map(|w| w.chars().find(|c| c.is_alphabetic()).map(|c| format!("{c}.")))
        .collect::<Vec<_>>()
        .join(" ")
}

fn ends_stop(s: &str) -> bool {
    s.ends_with('.') || s.ends_with('?') || s.ends_with('!')
}

/// One piece of an entry, as HTML and as plain text.
#[derive(Default)]
struct Both {
    html: String,
    text: String,
}

impl Both {
    fn push(&mut self, s: &str) {
        push_escaped_text(&mut self.html, s);
        self.text.push_str(s);
    }
    fn em(&mut self, s: &str) {
        self.html.push_str("<em>");
        push_escaped_text(&mut self.html, s);
        self.html.push_str("</em>");
        self.text.push_str(s);
    }
    fn raw(&mut self, html: &str, text: &str) {
        self.html.push_str(html);
        self.text.push_str(text);
    }
}

impl Reference {
    /// The raw value of the first of `names` that is present and not blank.
    pub fn raw(&self, names: &[&str]) -> Option<&str> {
        names.iter().find_map(|n| {
            self.fields.iter().find(|(k, v)| k == n && !v.trim().is_empty()).map(|(_, v)| v.as_str())
        })
    }

    /// A field flattened and trimmed.
    pub fn get(&self, names: &[&str]) -> Option<String> {
        self.raw(names).map(|v| flatten(v).trim().to_string()).filter(|v| !v.is_empty())
    }

    /// Authors, else editors.
    pub fn names(&self) -> Vec<Name> {
        let Some(raw) = self.raw(&["author"]).or_else(|| self.raw(&["editor"])) else { return Vec::new() };
        let groups: Vec<&str> = if self.records { split_top(raw, ";") } else { vec![raw] };
        let mut out = Vec::new();
        for g in groups {
            for n in split_top(g, " and ") {
                if !n.trim().is_empty() {
                    out.push(parse_name(n));
                }
            }
        }
        out
    }

    pub fn year(&self) -> String {
        if let Some(y) = self.get(&["year"]) {
            return y;
        }
        if let Some(d) = self.get(&["date"]) {
            let head: String = d.chars().take(4).collect();
            if head.len() == 4 && head.chars().all(|c| c.is_ascii_digit()) {
                return head;
            }
        }
        "n.d.".to_string()
    }

    pub fn title(&self) -> String {
        self.get(&["title"]).unwrap_or_default()
    }

    /// Family names for citations: `A`, `A and B`, `A et al.`; the title without names.
    pub fn authors_short(&self) -> String {
        let names = self.names();
        match names.as_slice() {
            [] => self.title(),
            [a] => a.family.clone(),
            [a, b] => format!("{} and {}", a.family, b.family),
            [a, ..] => format!("{} et al.", a.family),
        }
    }

    /// `Family, I. I.` joined with `, ` and `, & ` before the last.
    fn names_long(&self) -> String {
        let names: Vec<String> = self
            .names()
            .iter()
            .map(|n| {
                let i = initials(&n.given);
                if i.is_empty() {
                    n.family.clone()
                } else {
                    format!("{}, {i}", n.family)
                }
            })
            .collect();
        match names.split_last() {
            None => String::new(),
            Some((last, [])) => last.clone(),
            Some((last, rest)) => format!("{}, & {last}", rest.join(", ")),
        }
    }

    /// The sort key of an author-year list.
    pub fn sort_key(&self) -> (String, String, String) {
        let names = self.names_long();
        let lead = if names.is_empty() { self.title() } else { names };
        (lead.to_lowercase(), self.year().to_lowercase(), self.title().to_lowercase())
    }

    /// The entry as `(html, plain text)` (D88).
    pub fn entry(&self) -> (String, String) {
        let mut parts: Vec<Both> = Vec::new();
        let names = self.names_long();
        let year = self.year();
        let title = self.title();
        let container = self.get(&["journal", "booktitle", "container"]);
        let mut title_part = Both::default();
        if !title.is_empty() {
            if container.is_some() {
                title_part.push(&title);
            } else {
                title_part.em(&title);
            }
            if !ends_stop(&title) {
                title_part.push(".");
            }
        }
        let mut year_part = Both::default();
        if names.is_empty() {
            if !title_part.text.is_empty() {
                parts.push(title_part);
            }
            year_part.push(&format!("({year})."));
            parts.push(year_part);
        } else {
            year_part.push(&format!("{names} ({year})."));
            parts.push(year_part);
            if !title_part.text.is_empty() {
                parts.push(title_part);
            }
        }
        if let Some(c) = container {
            let mut b = Both::default();
            b.em(&c);
            if let Some(v) = self.get(&["volume"]) {
                b.push(&format!(", {v}"));
            }
            if let Some(n) = self.get(&["number", "issue"]) {
                b.push(&format!("({n})"));
            }
            if let Some(p) = self.get(&["pages"]) {
                b.push(&format!(", {p}"));
            }
            b.push(".");
            parts.push(b);
        }
        if let Some(p) = self.get(&["publisher", "school", "institution", "organization"]) {
            let mut b = Both::default();
            b.push(&p);
            if !ends_stop(&p) {
                b.push(".");
            }
            parts.push(b);
        }
        let link = match self.get(&["doi"]) {
            Some(d) if d.contains("://") => Some(d),
            Some(d) => Some(format!("https://doi.org/{d}")),
            None => self.get(&["url"]),
        };
        if let Some(u) = link.filter(|u| selfscribe_core::safety::url_allowed("href", "a", u)) {
            let mut html = String::from("<a href=\"");
            push_escaped_attr(&mut html, &u);
            html.push_str("\">");
            push_escaped_text(&mut html, &u);
            html.push_str("</a>");
            let mut b = Both::default();
            b.raw(&html, &u);
            parts.push(b);
        }
        let html = parts.iter().map(|p| p.html.as_str()).collect::<Vec<_>>().join(" ");
        let text = parts.iter().map(|p| p.text.as_str()).collect::<Vec<_>>().join(" ");
        (html, text)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn r(fields: &[(&str, &str)]) -> Reference {
        Reference {
            key: "k".into(),
            fields: fields.iter().map(|(a, b)| ((*a).into(), (*b).into())).collect(),
            records: false,
        }
    }

    #[test]
    fn names() {
        let x = r(&[("author", "Grace M. Hopper and {Remington Rand} and Lovelace, Ada")]);
        let n = x.names();
        assert_eq!(n[0], Name { family: "Hopper".into(), given: "Grace M.".into() });
        assert_eq!(n[1], Name { family: "Remington Rand".into(), given: String::new() });
        assert_eq!(n[2], Name { family: "Lovelace".into(), given: "Ada".into() });
        assert_eq!(x.authors_short(), "Hopper et al.");
    }

    #[test]
    fn entry_without_names() {
        let x = r(&[("title", "Why?")]);
        assert_eq!(x.entry(), ("<em>Why?</em> (n.d.).".into(), "Why? (n.d.).".into()));
    }
}
