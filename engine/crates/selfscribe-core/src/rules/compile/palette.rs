//! `palette` and `class` lines (D129, D130): named values, and CSS for a class without a rule.
//!
//! Both keep repeated CSS in one place. Neither adds syntax to CSS itself: rules read a palette
//! entry as `var(--NAME)`, and a class is styled with plain declarations.

use super::{Compiler, Frame, LineCtx, Pos};
use crate::diag::Severity;
use crate::rules::lex::{self, Lexed};
use crate::rules::{ClassStyle, Origin, PaletteEntry};
use crate::safety;

/// A palette name: a lower-case letter, then lower-case letters, digits and `-`.
fn valid_palette_name(s: &str) -> bool {
    let mut chars = s.chars();
    chars.next().is_some_and(|c| c.is_ascii_lowercase())
        && chars.all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

/// A class name: a letter, then letters, digits, `-` and `_`.
fn valid_class_name(s: &str) -> bool {
    let mut chars = s.chars();
    chars.next().is_some_and(|c| c.is_ascii_alphabetic())
        && chars.all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

/// Pseudo-classes a `class` selector may use (D130 addendum); `nth-child` takes an argument.
const PSEUDO_CLASSES: &[&str] = &["hover", "first-child", "last-child", "nth-child"];
/// Pseudo-elements a `class` selector may end with.
const PSEUDO_ELEMENTS: &[&str] = &["before", "after", "marker"];
/// The allowed pseudos, for messages.
const PSEUDO_HELP: &str = "::before, ::after, ::marker, :hover, :first-child, :last-child or :nth-child()";

/// An `:nth-child()` argument: `odd`, `even`, or digits, `n`, `+` and `-` (`2n+1`).
fn valid_nth(arg: &str) -> bool {
    arg == "odd"
        || arg == "even"
        || (!arg.is_empty() && arg.bytes().all(|b| b.is_ascii_digit() || matches!(b, b'n' | b'+' | b'-')))
}

/// Checks the pseudos after a class or element name (`:hover::after`): allowed
/// pseudo-classes, then at most one pseudo-element, which must end the selector (`last`).
fn valid_pseudos(s: &str, last: bool) -> bool {
    let mut rest = s;
    while !rest.is_empty() {
        if let Some(r) = rest.strip_prefix("::") {
            let end = r.find(':').unwrap_or(r.len());
            let name = r.get(..end).unwrap_or("");
            return last && end == r.len() && PSEUDO_ELEMENTS.contains(&name);
        }
        let Some(r) = rest.strip_prefix(':') else { return false };
        let end = r.find([':', '(']).unwrap_or(r.len());
        let name = r.get(..end).unwrap_or("");
        if !PSEUDO_CLASSES.contains(&name) {
            return false;
        }
        rest = r.get(end..).unwrap_or("");
        if name == "nth-child" {
            let Some(arg) = rest.strip_prefix('(') else { return false };
            let Some(close) = arg.find(')') else { return false };
            if !valid_nth(arg.get(..close).unwrap_or("")) {
                return false;
            }
            rest = arg.get(close + 1..).unwrap_or("");
        } else if rest.starts_with('(') {
            return false;
        }
    }
    true
}

/// An element name for the descendant part: a lower-case letter, then lower-case letters
/// and digits (`p`, `h3`, `li`).
fn valid_element(s: &str) -> bool {
    let mut chars = s.chars();
    chars.next().is_some_and(|c| c.is_ascii_lowercase())
        && chars.all(|c| c.is_ascii_lowercase() || c.is_ascii_digit())
}

/// Splits `name:pseudos` at its first `:`.
fn split_pseudos(s: &str) -> (&str, &str) {
    s.find(':').map_or((s, ""), |i| (s.get(..i).unwrap_or(s), s.get(i..).unwrap_or("")))
}

/// Splits `VALUE dark VALUE` at a `dark` word outside parentheses and quotes.
fn split_dark(text: &str) -> (&str, Option<&str>) {
    let bytes = text.as_bytes();
    let mut depth = 0i32;
    let mut quote: Option<u8> = None;
    let mut i = 0usize;
    while let Some(&b) = bytes.get(i) {
        match quote {
            Some(q) => {
                if b == q {
                    quote = None;
                }
            }
            None => match b {
                b'"' | b'\'' => quote = Some(b),
                b'(' => depth += 1,
                b')' => depth -= 1,
                b' ' | b'\t' if depth == 0 => {
                    let rest = text.get(i..).unwrap_or("").trim_start_matches(lex::is_ws);
                    if let Some(after) = rest.strip_prefix("dark") {
                        if after.is_empty() || after.starts_with(lex::is_ws) {
                            let value = text.get(..i).unwrap_or("").trim_end_matches(lex::is_ws);
                            let dark = after.trim_matches(lex::is_ws);
                            return (value, if dark.is_empty() { None } else { Some(dark) });
                        }
                    }
                }
                _ => {}
            },
        }
        i += 1;
    }
    (text.trim_end_matches(lex::is_ws), None)
}

/// Whether a palette value can be used as a CSS value: safe (D42) and one value only.
fn value_ok(v: &str) -> bool {
    !v.is_empty() && !v.contains([';', '{', '}']) && safety::css_decl_safe(v)
}

impl Compiler<'_, '_> {
    fn origin(fr: &Frame<'_>, pos: Pos) -> Origin {
        Origin { file: fr.key.clone(), line: pos.line, col: pos.col, level: fr.level }
    }

    /// One palette entry, `NAME VALUE [dark VALUE]`, starting at token `first` of the line.
    pub(super) fn palette_entry(&mut self, fr: &Frame<'_>, lc: LineCtx<'_>, lx: &Lexed, first: usize) {
        let Some(&name_tok) = lx.toks.get(first) else { return };
        let pos = lc.pos(name_tok);
        let name = name_tok.text(lc.text);
        if !valid_palette_name(name) {
            let msg = format!(
                "palette name '{name}': use lower-case letters, digits and -, starting with a letter"
            );
            self.diag(fr.file.as_ref(), Severity::Warning, pos, msg);
            return;
        }
        // The editor's own tokens (its colours, syntax colours and faces) are set on the same
        // elements in hybrid mode; a palette entry of that name would restyle the editor.
        if let Some(prefix) = ["ui-", "syn-", "font-", "ed-", "cm-", "pg-", "self-", "selfp-"]
            .into_iter()
            .find(|p| name.starts_with(p))
        {
            self.diag(
                fr.file.as_ref(),
                Severity::Warning,
                pos,
                format!("palette '{name}': names starting with {prefix} belong to the editor"),
            );
            return;
        }
        self.deco(fr, lc.span(name_tok.start, name_tok.end), "self-rb-attr", None);
        // The value reads like CSS, `dark` like a rule's option.
        for tok in lx.toks.iter().skip(first + 1) {
            let class = if tok.text(lc.text) == "dark" { "self-rb-modifier" } else { "self-rb-style" };
            self.deco(fr, lc.span(tok.start, tok.end), class, None);
        }
        let (value, dark) = split_dark(lx.rest(lc.text, first + 1));
        if value.is_empty() {
            self.diag(fr.file.as_ref(), Severity::Warning, pos, format!("palette '{name}' has no value"));
            return;
        }
        if !value_ok(value) {
            self.diag(
                fr.file.as_ref(),
                Severity::Warning,
                pos,
                format!("palette '{name}': unsafe or invalid value '{value}'"),
            );
            return;
        }
        let mut dark = dark.map(str::to_string);
        if let Some(d) = dark.as_deref() {
            if !value_ok(d) {
                self.diag(
                    fr.file.as_ref(),
                    Severity::Warning,
                    pos,
                    format!("palette '{name}': unsafe or invalid dark value '{d}'"),
                );
                dark = None;
            } else if d.contains("gradient(") || value.contains("gradient(") {
                let msg = format!("palette '{name}': a dark value works for colours only; make the gradient from palette colours instead");
                self.diag(fr.file.as_ref(), Severity::Warning, pos, msg);
                dark = None;
            }
        }
        let entry = PaletteEntry {
            name: name.to_string(),
            value: value.to_string(),
            dark,
            origin: Self::origin(fr, pos),
        };
        let mine = self.palette_main.iter().find(|(n, _)| n == name).map(|(_, p)| *p);
        if let Some(old) = self.palette.iter().find(|e| e.name == entry.name) {
            if !fr.main {
                // A rulebook `use`d below the document's own entry replaces it (the later one
                // wins); say so where the document wrote it.
                if let Some(at) = mine {
                    let msg = format!(
                        "palette '{name}' is replaced by {} (line {}): write this entry after the `use` line",
                        entry.origin.file, entry.origin.line
                    );
                    self.diag(None, Severity::Warning, at, msg);
                }
            } else if old.dark.is_some() && entry.dark.is_none() {
                let msg = format!("palette '{name}' replaces an entry with a dark shade ({} line {}); add `dark COLOUR` to keep one for dark pages", old.origin.file, old.origin.line);
                self.diag(fr.file.as_ref(), Severity::Info, pos, msg);
            }
        }
        if fr.main {
            self.palette_main.retain(|(n, _)| n != name);
            self.palette_main.push((name.to_string(), pos));
        }
        if let Some(old) = self.palette.iter_mut().find(|e| e.name == entry.name) {
            *old = entry;
        } else {
            self.palette.push(entry);
        }
    }

    /// `class NAME { css }` (D130).
    pub(super) fn class_line(&mut self, fr: &Frame<'_>, lc: LineCtx<'_>, pos: Pos) {
        let lx = lex::lex(lc.text, lex::Track::Always);
        let Some(&name_tok) = lx.toks.get(1) else {
            self.diag(fr.file.as_ref(), Severity::Error, pos, "missing class name");
            return;
        };
        let npos = lc.pos(name_tok);
        let (name, head_pseudos) = split_pseudos(name_tok.text(lc.text).trim_start_matches('.'));
        if !valid_class_name(name) {
            let msg = format!("class name '{name}': use letters, digits, - and _, starting with a letter");
            self.diag(fr.file.as_ref(), Severity::Warning, npos, msg);
            return;
        }
        if name.starts_with("self-") {
            self.diag(
                fr.file.as_ref(),
                Severity::Warning,
                npos,
                format!("class '{name}': names starting with self- belong to Selfscribe"),
            );
            return;
        }
        // The editor's own elements sit around and inside the document (CodeMirror's `cm-`,
        // the app's `ed-` and `pg-`); a class of that name would restyle the app.
        if let Some(prefix) = ["cm-", "ed-", "pg-"].into_iter().find(|p| name.starts_with(p)) {
            self.diag(
                fr.file.as_ref(),
                Severity::Warning,
                npos,
                format!("class '{name}': names starting with {prefix} belong to the editor"),
            );
            return;
        }
        // The name as a target, its pseudos (`:hover`, `::after`) as modifiers (D130 addendum).
        let name_end = name_tok.start + name_tok.text(lc.text).len() - head_pseudos.len();
        self.deco(fr, lc.span(name_tok.start, name_end), "self-rb-target", None);
        if !head_pseudos.is_empty() {
            self.deco(fr, lc.span(name_end, name_tok.end), "self-rb-modifier", None);
        }
        // The selector after `.NAME` (D130 addendum): pseudos, then one element inside it,
        // either a descendant (`card h3`) or a child (`card > p`). Nothing else can follow,
        // so the selector stays inside the class and therefore inside the document.
        let part = lx.toks.get(2).map(|t| t.text(lc.text)).filter(|t| !t.starts_with('{'));
        let (selector, css_at) = if let Some(part) = part {
            let child = part == ">";
            let elem = if child {
                lx.toks.get(3).map(|t| t.text(lc.text)).filter(|t| !t.starts_with('{'))
            } else {
                Some(part)
            };
            let (el, el_pseudos) = split_pseudos(elem.unwrap_or(""));
            let at = if child { 4 } else { 3 };
            let more = lx.toks.get(at).is_some_and(|t| !t.text(lc.text).starts_with('{'));
            if more
                || !valid_element(el)
                || !valid_pseudos(el_pseudos, true)
                || !valid_pseudos(head_pseudos, false)
            {
                let msg = format!(
                    "class '{name}': after the name only an element (h3, > p) and {PSEUDO_HELP} may follow"
                );
                self.diag(fr.file.as_ref(), Severity::Warning, npos, msg);
                return;
            }
            // The rest of the selector: `>` as a modifier, the element as a target, its
            // pseudos as modifiers, so the line reads as the selector it is.
            if let Some(&t) = lx.toks.get(2) {
                if child {
                    self.deco(fr, lc.span(t.start, t.end), "self-rb-modifier", None);
                }
            }
            if let Some(&t) = lx.toks.get(at - 1) {
                let el_end = t.start + el.len();
                self.deco(fr, lc.span(t.start, el_end), "self-rb-target", None);
                if el_end < t.end {
                    self.deco(fr, lc.span(el_end, t.end), "self-rb-modifier", None);
                }
            }
            let comb = if child { " > " } else { " " };
            (format!("{head_pseudos}{comb}{el}{el_pseudos}"), at)
        } else {
            if !valid_pseudos(head_pseudos, true) {
                let msg = format!("class '{name}': after the name only {PSEUDO_HELP} may follow");
                self.diag(fr.file.as_ref(), Severity::Warning, npos, msg);
                return;
            }
            (head_pseudos.to_string(), 2)
        };
        let Some(&css_tok) = lx.toks.get(css_at) else {
            self.diag(fr.file.as_ref(), Severity::Warning, npos, format!("class '{name}' has no {{ css }}"));
            return;
        };
        let css = css_tok.text(lc.text);
        let Some(inner) = css.strip_prefix('{').map(|s| s.strip_suffix('}').unwrap_or(s)) else {
            self.diag(
                fr.file.as_ref(),
                Severity::Warning,
                lc.pos(css_tok),
                format!("class '{name}': expected {{ css }} after the name"),
            );
            return;
        };
        self.deco(fr, lc.span(css_tok.start, css_tok.end), "self-rb-style", None);
        let mut style = Vec::new();
        for decl in safety::split_css_decls(inner) {
            if safety::css_decl_safe(&decl) {
                style.push(decl);
            } else {
                self.diag(
                    fr.file.as_ref(),
                    Severity::Warning,
                    lc.pos(css_tok),
                    format!("unsafe css dropped: '{decl}'"),
                );
            }
        }
        if lx.toks.len() > css_at + 1 {
            let extra = lx.rest(lc.text, css_at + 1);
            self.diag(
                fr.file.as_ref(),
                Severity::Warning,
                npos,
                format!("class '{name}': unexpected '{extra}' after the css"),
            );
        }
        self.class_at.retain(|(n, k, _, _)| !(n == name && *k == fr.key));
        self.class_at.push((name.to_string(), fr.key.clone(), fr.file.clone(), npos));
        // The words are expanded once the palette is complete (`finish`, D275).
        let entry = ClassStyle {
            name: name.to_string(),
            selector,
            style: Vec::new(),
            style_src: style,
            origin: Self::origin(fr, npos),
        };
        let at = (fr.file.clone(), lc.pos(css_tok));
        if let Some(i) =
            self.classes.iter().position(|c| c.name == entry.name && c.selector == entry.selector)
        {
            if let Some(old) = self.classes.get_mut(i) {
                *old = entry;
            }
            if let Some(p) = self.class_pos.get_mut(i) {
                *p = at;
            }
        } else {
            self.classes.push(entry);
            self.class_pos.push(at);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::split_dark;

    #[test]
    fn dark_is_found_outside_parentheses_only() {
        assert_eq!(split_dark("#7c5cff dark #b197fc"), ("#7c5cff", Some("#b197fc")));
        assert_eq!(split_dark("#7c5cff"), ("#7c5cff", None));
        assert_eq!(
            split_dark("color-mix(in srgb, dark 5%, red)"),
            ("color-mix(in srgb, dark 5%, red)", None)
        );
        assert_eq!(
            split_dark("rgb(0 0 0 / 50%)  dark  rgb(255 255 255 / 50%)"),
            ("rgb(0 0 0 / 50%)", Some("rgb(255 255 255 / 50%)"))
        );
        assert_eq!(split_dark("darkblue dark navy"), ("darkblue", Some("navy")));
        assert_eq!(split_dark("#fff dark"), ("#fff", None));
    }
}
