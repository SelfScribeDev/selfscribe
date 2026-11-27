//! Conditional text (D137, D164): `{{#if paid}}Thank you.{{else}}Please pay.{{/if}}`,
//! `{{#unless vip}}…{{/unless}}`, with conditions `name`, `not name`, `name = value`, `!=`,
//! `<`, `<=`, `>` and `>=`.
//!
//! The editor chose the text before it handed a document to the engine, so the command line
//! and the embeddable renderer showed every branch with the markers between them. The engine
//! now makes the same choice, from the values it already has (host `vars` first, then the
//! document's settings, as the `var` target reads them), before the body's lines are read:
//! a branch may hold whole blocks (a heading, a list, table rows). This is a port of
//! `apps/editor/src/features/export/conditions.ts`, and it behaves the same.
//!
//! Only documents that say `{{name}}` is a field choose: those with a rule whose target is
//! `var`. A plain document that merely shows the markers (in a code block, say) is left as it
//! is written. The text keeps its length in bytes: what is left out becomes spaces (in place
//! inside a line, at the end of the line before otherwise), so every span still points at the
//! bytes it came from. A marker alone on its line takes its line with it, so a branch of
//! blocks leaves no blank line behind (a conditional table row does not cut the table in two).
//! A marker that does not pair up stays as it is written.

use crate::ast::Settings;
use crate::rules::RuleTable;

/// The words that make a value false (and an empty value).
const FALSE: [&str; 8] = ["", "0", "no", "n", "false", "off", "none", "-"];

/// Where a condition's names find their values: the host's first, then the document's.
pub(crate) struct Values<'v> {
    pub host: &'v [(String, String)],
    pub settings: &'v Settings,
}

impl Values<'_> {
    /// A name's value: its exact name, else the first that differs only in case; `None` when
    /// there is none. Host values come before the document's settings, as for `var`.
    fn get(&self, name: &str) -> Option<&str> {
        if let Some((_, v)) = self.host.iter().find(|(k, _)| k == name) {
            return Some(v);
        }
        if let Some(v) = self.settings.get(name) {
            return Some(v);
        }
        let lower = name.to_lowercase();
        if let Some((_, v)) = self.host.iter().find(|(k, _)| k.to_lowercase() == lower) {
            return Some(v);
        }
        if let Some((_, v)) = self.settings.values.iter().find(|(k, _)| k.to_lowercase() == lower) {
            return Some(v);
        }
        if lower == "title" {
            return self.settings.title.as_deref();
        }
        None
    }
}

/// True when the document says `{{name}}` is a field: one of its rules (its own or a
/// rulebook's) has the `var` target. Only such documents choose conditional text.
pub(crate) fn opted_in(table: &RuleTable) -> bool {
    table.rules.iter().any(|r| r.is_active() && r.target == "var")
}

/// Whether a value counts as yes: anything but empty, `0`, `no`, `n`, `false`, `off`, `none`
/// or `-`.
pub(crate) fn truthy(value: Option<&str>) -> bool {
    let v = value.unwrap_or("").trim().to_lowercase();
    !FALSE.contains(&v.as_str())
}

/// `s` as a JavaScript `Number()` reads it, for the editor's comparisons to agree: decimal
/// numbers with an optional sign, fraction and exponent, `0x`, `0o` and `0b` integers, and
/// the empty text as 0. `None` where it gives `NaN`.
fn number(s: &str) -> Option<f64> {
    let s = s.trim();
    if s.is_empty() {
        return Some(0.0);
    }
    for (prefix, radix) in [("0x", 16), ("0o", 8), ("0b", 2)] {
        if let Some(digits) = s.strip_prefix(prefix) {
            // `as` is exact up to 2^53, which is all JavaScript keeps too.
            #[allow(clippy::cast_precision_loss)]
            return u64::from_str_radix(digits, radix).ok().map(|n| n as f64);
        }
    }
    let body = s.strip_prefix(['+', '-']).unwrap_or(s);
    let (mantissa, exponent) = match body.find(['e', 'E']) {
        Some(i) => (body.get(..i).unwrap_or(""), Some(body.get(i + 1..).unwrap_or(""))),
        None => (body, None),
    };
    let (int, frac) = mantissa.split_once('.').unwrap_or((mantissa, ""));
    let digits = |t: &str| t.bytes().all(|b| b.is_ascii_digit());
    if !digits(int) || !digits(frac) || (int.is_empty() && frac.is_empty()) {
        return None;
    }
    if let Some(e) = exponent {
        let e = e.strip_prefix(['+', '-']).unwrap_or(e);
        if e.is_empty() || !digits(e) {
            return None;
        }
    }
    s.parse::<f64>().ok().filter(|n| n.is_finite())
}

/// The operators of a comparison, longest first where one starts another.
const OPS: [&str; 7] = ["!=", "==", "<=", ">=", "=", "<", ">"];

/// `(left, operator, right)` of a comparison: the first place after at least one character
/// where an operator follows (spaces between allowed), like `^(.+?)\s*(OP)\s*(.*)$`.
fn comparison(c: &str) -> Option<(&str, &'static str, &str)> {
    if c.contains(['\n', '\r']) {
        return None;
    }
    let mut chars = c.char_indices();
    chars.next()?;
    for (k, _) in chars {
        let rest = c.get(k..)?;
        let after = rest.trim_start();
        if let Some(op) = OPS.iter().find(|op| after.starts_with(**op)) {
            let left = c.get(..k)?;
            let right = after.get(op.len()..)?;
            return Some((left, op, right));
        }
    }
    None
}

/// `s` without one pair of matching quotes around it (`"Oslo"`, `'Oslo'`).
fn unquote(s: &str) -> &str {
    for q in ['"', '\''] {
        if let Some(inner) = s.strip_prefix(q).and_then(|r| r.strip_suffix(q)) {
            return inner;
        }
    }
    s
}

/// Whether a condition holds: `paid` (the value is yes), `city = Oslo`, `city != Oslo`
/// (without regard to case or outer spaces; quotes around the value are optional),
/// `cost > 2000`, `due <= 2026-12-31` (`<`, `<=`, `>`, `>=`), and `not paid` or `!paid`.
pub(crate) fn holds(condition: &str, values: &Values<'_>) -> bool {
    let mut c = condition.trim();
    let mut negate = false;
    if let Some(rest) = c.strip_prefix('!') {
        negate = true;
        c = rest.trim();
    } else if c.get(..3).is_some_and(|w| w.eq_ignore_ascii_case("not"))
        && c.get(3..).and_then(|r| r.chars().next()).is_some_and(char::is_whitespace)
    {
        // `not paid`; a name that starts with "not" (`notes`) is still a name.
        negate = true;
        c = c.get(3..).unwrap_or("").trim();
    }
    let result = match comparison(c) {
        Some((left, op, right)) => {
            let left = values.get(left.trim()).unwrap_or("").trim().to_lowercase();
            let right = unquote(right.trim()).trim().to_lowercase();
            match op {
                "!=" => left != right,
                "=" | "==" => left == right,
                _ => {
                    // More and less (D164): numbers as numbers (`cost > 2000`), anything else in
                    // text order, which is right for dates written year first. An empty value
                    // is neither more nor less.
                    let bare = |s: &str| {
                        s.chars().filter(|ch| !ch.is_whitespace() && *ch != ',').collect::<String>()
                    };
                    let order = if left.is_empty() || right.is_empty() {
                        None
                    } else if let (Some(a), Some(b)) = (number(&bare(&left)), number(&bare(&right))) {
                        a.partial_cmp(&b)
                    } else {
                        Some(left.cmp(&right))
                    };
                    order.is_some_and(|o| match op {
                        "<" => o.is_lt(),
                        ">" => o.is_gt(),
                        "<=" => o.is_le(),
                        _ => o.is_ge(),
                    })
                }
            }
        }
        None => truthy(values.get(c)),
    };
    result != negate
}

/// Whether a text has any opening marker (cheap: no pairing).
pub(crate) fn has_conditions(text: &str) -> bool {
    let mut i = 0;
    while let Some(off) = text.get(i..).and_then(|r| r.find("{{")) {
        let after = text.get(i + off + 2..).unwrap_or("").trim_start();
        for kw in ["#if", "#unless"] {
            if let Some(rest) = after.strip_prefix(kw) {
                if !rest.chars().next().is_some_and(word_char) {
                    return true;
                }
            }
        }
        i += off + 1;
    }
    false
}

/// `[\w-]`: a character that would make a keyword part of a longer name.
fn word_char(c: char) -> bool {
    c.is_ascii_alphanumeric() || c == '_' || c == '-'
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Kind {
    If,
    Unless,
    Else,
    EndIf,
    EndUnless,
}

const KEYWORDS: [(&str, Kind); 5] = [
    ("#if", Kind::If),
    ("#unless", Kind::Unless),
    ("else", Kind::Else),
    ("/if", Kind::EndIf),
    ("/unless", Kind::EndUnless),
];

#[derive(Clone, Copy, Debug)]
struct Token<'t> {
    kind: Kind,
    arg: &'t str,
    from: usize,
    to: usize,
}

/// The marker whose `{{` is at byte `at`, if one is: a keyword, then its argument up to the
/// first `}}` with no other brace before it.
fn token_at(text: &str, at: usize) -> Option<Token<'_>> {
    let rest = text.get(at..)?.strip_prefix("{{")?;
    let trimmed = rest.trim_start();
    let mut pos = at + 2 + (rest.len() - trimmed.len());
    let &(kw, kind) = KEYWORDS.iter().find(|(k, _)| trimmed.starts_with(k))?;
    pos += kw.len();
    let tail = text.get(pos..)?;
    if tail.chars().next().is_some_and(word_char) {
        return None;
    }
    let end = tail.find(['{', '}'])?;
    if !tail.get(end..)?.starts_with("}}") {
        return None;
    }
    Some(Token { kind, arg: tail.get(..end)?.trim(), from: at, to: pos + end + 2 })
}

/// Every marker from byte `start` on, left to right.
fn all_tokens(text: &str, start: usize) -> Vec<Token<'_>> {
    let mut out = Vec::new();
    let mut i = start;
    while let Some(off) = text.get(i..).and_then(|r| r.find("{{")) {
        let at = i + off;
        match token_at(text, at) {
            Some(t) => {
                i = t.to;
                out.push(t);
            }
            None => i = at + 1,
        }
    }
    out
}

/// The markers that pair up: an opening one, its `else` (if any) and its closing one. A
/// second `else` in one block is text.
fn paired(all: Vec<Token<'_>>) -> Vec<Token<'_>> {
    let mut keep = vec![false; all.len()];
    let mut stack: Vec<(usize, Option<usize>)> = Vec::new();
    for (i, t) in all.iter().enumerate() {
        match t.kind {
            Kind::If | Kind::Unless => stack.push((i, None)),
            Kind::Else => {
                if let Some(top) = stack.last_mut() {
                    if top.1.is_none() {
                        top.1 = Some(i);
                    }
                }
            }
            Kind::EndIf | Kind::EndUnless => {
                let want = if t.kind == Kind::EndIf { Kind::If } else { Kind::Unless };
                let Some(&(open, els)) = stack.last() else { continue };
                if all.get(open).map(|o| o.kind) != Some(want) {
                    continue;
                }
                stack.pop();
                for k in [Some(open), els, Some(i)].into_iter().flatten() {
                    if let Some(slot) = keep.get_mut(k) {
                        *slot = true;
                    }
                }
            }
        }
    }
    all.into_iter().zip(keep).filter_map(|(t, k)| k.then_some(t)).collect()
}

/// A marker alone on its line takes the whole line, its line break included.
fn whole_line(bytes: &[u8], t: &Token<'_>) -> (usize, usize) {
    let mut a = t.from;
    while a > 0 && matches!(bytes.get(a - 1), Some(b' ' | b'\t')) {
        a -= 1;
    }
    let mut b = t.to;
    while matches!(bytes.get(b), Some(b' ' | b'\t' | b'\r')) {
        b += 1;
    }
    let starts_line = a == 0 || bytes.get(a - 1) == Some(&b'\n');
    let ends_line = b >= bytes.len() || bytes.get(b) == Some(&b'\n');
    if starts_line && ends_line {
        return (a, if b < bytes.len() { b + 1 } else { b });
    }
    (t.from, t.to)
}

/// `text` with its conditional blocks chosen: the branch that holds is kept, the other and
/// the markers are left out. Only the text from byte `start` (the body) is read. With
/// `keep_length`, what is left out becomes spaces, so the result has the same length in bytes
/// and every kept character other than a line break or a space is where it was. `None` when
/// nothing changes.
pub(crate) fn choose(text: &str, start: usize, values: &Values<'_>, keep_length: bool) -> Option<String> {
    if !has_conditions(text.get(start..)?) {
        return None;
    }
    let tokens = paired(all_tokens(text, start));
    if tokens.is_empty() {
        return None;
    }
    let bytes = text.as_bytes();
    let mut gone = vec![false; bytes.len()];
    let mut drop = |a: usize, b: usize| {
        if let Some(range) = gone.get_mut(a..b.min(bytes.len())) {
            range.fill(true);
        }
    };
    // Each open block: whether its condition holds, and whether it is in its else branch.
    let mut stack: Vec<(bool, bool)> = Vec::new();
    let shown = |stack: &[(bool, bool)]| stack.iter().all(|&(h, in_else)| h != in_else);
    let mut pos = start;
    for t in &tokens {
        let (a, b) = whole_line(bytes, t);
        if !shown(&stack) {
            drop(pos, a);
        }
        drop(a, b);
        match t.kind {
            Kind::If | Kind::Unless => {
                let h = holds(t.arg, values);
                stack.push((if t.kind == Kind::If { h } else { !h }, false));
            }
            Kind::Else => {
                if let Some(top) = stack.last_mut() {
                    top.1 = true;
                }
            }
            Kind::EndIf | Kind::EndUnless => {
                stack.pop();
            }
        }
        pos = pos.max(b);
    }
    if !shown(&stack) {
        drop(pos, bytes.len());
    }
    let mut out: Vec<u8> = Vec::with_capacity(bytes.len());
    if !keep_length {
        out.extend(bytes.iter().zip(&gone).filter(|(_, g)| !**g).map(|(b, _)| *b));
        return String::from_utf8(out).ok();
    }
    // The same text, with the bytes left out as spaces: inside a line where something is
    // already written on it, else at the end of the line before (so the next line keeps its
    // indent, and a removed line does not leave a blank one).
    let mut line_has_text = false;
    let mut last_break: Option<usize> = None;
    let mut pad = 0usize;
    for (&ch, &g) in bytes.iter().zip(&gone) {
        if g {
            pad += 1;
            continue;
        }
        if pad > 0 {
            match last_break {
                Some(lb) if !line_has_text => {
                    // Before the line break that ends the line before (and its \r, if any).
                    let at = if lb > 0 && out.get(lb - 1) == Some(&b'\r') { lb - 1 } else { lb };
                    out.splice(at..at, std::iter::repeat(b' ').take(pad));
                    last_break = Some(lb + pad);
                }
                _ => out.extend(std::iter::repeat(b' ').take(pad)),
            }
            pad = 0;
        }
        out.push(ch);
        if ch == b'\n' {
            last_break = Some(out.len() - 1);
            line_has_text = false;
        } else if !matches!(ch, b' ' | b'\t' | b'\r') {
            line_has_text = true;
        }
    }
    out.extend(std::iter::repeat(b' ').take(pad));
    String::from_utf8(out).ok()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ast::NodeKind;
    use crate::options::ParseOptions;
    use crate::rules::kernel;
    use crate::{Document, Node};

    fn row(pairs: &[(&str, &str)]) -> Vec<(String, String)> {
        pairs.iter().map(|(k, v)| ((*k).to_string(), (*v).to_string())).collect()
    }

    fn holds_in(cond: &str, pairs: &[(&str, &str)]) -> bool {
        let host = row(pairs);
        let settings = Settings::default();
        holds(cond, &Values { host: &host, settings: &settings })
    }

    /// `applyConditions(text, row)` of the editor: reads after the rules block, if any.
    fn apply(text: &str, pairs: &[(&str, &str)], keep_length: bool) -> String {
        let host = row(pairs);
        let settings = Settings::default();
        let split = kernel::split(text);
        let start = if split.has_block() { split.body_start } else { 0 };
        choose(text, start, &Values { host: &host, settings: &settings }, keep_length)
            .unwrap_or_else(|| text.to_string())
    }

    #[test]
    fn knows_yes_from_no() {
        for v in ["yes", "x", "1", "paid", "2026-01-01", " Y "] {
            assert!(truthy(Some(v)), "{v:?}");
        }
        for v in ["", "  ", "0", "no", "No", "n", "false", "FALSE", "off", "none", "-"] {
            assert!(!truthy(Some(v)), "{v:?}");
        }
        assert!(!truthy(None));
    }

    #[test]
    fn tests_a_column_compares_it_and_says_not() {
        let r = [("Paid", "yes"), ("City", " Oslo "), ("vip", "")];
        assert!(holds_in("paid", &r));
        assert!(!holds_in("vip", &r));
        assert!(!holds_in("missing", &r));
        assert!(holds_in("city = oslo", &r));
        // More and less: numbers as numbers, the rest in text order (dates written year first).
        let bill =
            [("cost", "3360"), ("hours", "4.5"), ("due", "2026-11-30"), ("none", ""), ("big", "1,250")];
        let h = |c: &str| holds_in(c, &bill);
        assert_eq!(
            [h("cost > 2000"), h("cost < 2000"), h("cost >= 3360"), h("cost <= 3359")],
            [true, false, true, false]
        );
        assert_eq!([h("hours < 10"), h("big > 999"), h("not cost > 5000")], [true, true, true]);
        assert_eq!([h("due < 2026-12-01"), h("due >= 2026-12-01")], [true, false]);
        assert_eq!([h("none > 0"), h("none < 0"), h("missing <= 1")], [false, false, false]);
        assert!(holds_in("City = \"Oslo\"", &r));
        assert!(!holds_in("city == Bergen", &r));
        assert!(holds_in("city != Bergen", &r));
        assert!(holds_in("not vip", &r));
        assert!(!holds_in("!paid", &r));
        // A column whose name starts with "not" is still a column.
        assert!(holds_in("notes", &[("notes", "x")]));
    }

    #[test]
    fn keeps_the_branch_that_holds_inline() {
        let t = "Dear {{name}}, {{#if paid}}thank you.{{else}}please pay by Friday.{{/if}} Bye.";
        assert_eq!(apply(t, &[("paid", "yes")], false), "Dear {{name}}, thank you. Bye.");
        assert_eq!(apply(t, &[("paid", "no")], false), "Dear {{name}}, please pay by Friday. Bye.");
        let u = "{{#unless vip}}Seats are not numbered.{{/unless}}";
        assert_eq!(apply(u, &[("vip", "")], false), "Seats are not numbered.");
        assert_eq!(apply(u, &[("vip", "yes")], false), "");
    }

    #[test]
    fn takes_whole_lines_for_block_branches_and_nests() {
        let t = [
            "# Invoice",
            "{{#if vip}}",
            "## Lounge",
            "",
            "- Free coffee",
            "{{#if late}}",
            "Late check-in.",
            "{{/if}}",
            "{{else}}",
            "Standard seats.",
            "{{/if}}",
            "Thanks.",
            "",
        ]
        .join("\n");
        assert_eq!(
            apply(&t, &[("vip", "y"), ("late", "y")], false),
            "# Invoice\n## Lounge\n\n- Free coffee\nLate check-in.\nThanks.\n"
        );
        assert_eq!(
            apply(&t, &[("vip", "y"), ("late", "")], false),
            "# Invoice\n## Lounge\n\n- Free coffee\nThanks.\n"
        );
        assert_eq!(apply(&t, &[("vip", ""), ("late", "y")], false), "# Invoice\nStandard seats.\nThanks.\n");
    }

    #[test]
    fn leaves_markers_that_do_not_pair_up_as_they_are() {
        assert_eq!(apply("a {{#if x}} b", &[("x", "")], false), "a {{#if x}} b");
        assert_eq!(apply("a {{/if}} b", &[], false), "a {{/if}} b");
        assert_eq!(apply("{{#if x}}a{{/unless}}", &[("x", "y")], false), "{{#if x}}a{{/unless}}");
        assert_eq!(apply("{{#if x}}a{{else}}b{{else}}c{{/if}}", &[("x", "")], false), "b{{else}}c");
        assert!(!has_conditions("plain {{name}}"));
        assert!(!has_conditions("{{#iffy}} {{#if-x}}"));
        assert!(has_conditions("{{ #unless x}}"));
        assert_eq!(apply("plain {{name}}", &[], false), "plain {{name}}");
    }

    #[test]
    fn reads_only_the_body_not_the_rules_block() {
        let t = "~~~ selfscribe\nset x {{#if a}}keep{{/if}}\n~~~\n{{#if a}}A{{/if}}";
        assert_eq!(apply(t, &[("a", "")], false), "~~~ selfscribe\nset x {{#if a}}keep{{/if}}\n~~~\n");
    }

    #[test]
    fn keeps_the_length_in_utf8_and_every_kept_line_where_it_was() {
        let t = "~~~ selfscribe\n~~~\nDear {{#if vip}}honoured {{/if}}guest,\n{{#if paid}}\n- Merci, café payé.\n{{else}}\n- Please pay.\n{{/if}}\n  {{#if vip}}- lounge{{/if}}\nEnd ünd.";
        let norm = |s: &str| {
            let mut s = s.to_string();
            while s.contains(" \n") {
                s = s.replace(" \n", "\n");
            }
            while s.contains("  ") {
                s = s.replace("  ", " ");
            }
            s.trim_end_matches(' ').to_string()
        };
        for r in [[("vip", "y"), ("paid", "y")], [("vip", ""), ("paid", "")], [("vip", "y"), ("paid", "")]] {
            let out = apply(t, &r, true);
            assert_eq!(out.len(), t.len());
            // The text after the last marker stays where it was.
            assert_eq!(out.as_bytes()[out.len() - 9..], t.as_bytes()[t.len() - 9..]);
            // No kept line gains an indent: what is left out goes to the end of the line before.
            assert!(
                !out.split('\n').skip(1).any(|l| l.starts_with("   ") && !l.trim().is_empty()),
                "{out:?}"
            );
            // And it reads like the export.
            assert_eq!(norm(&out), norm(&apply(t, &r, false)));
        }
        assert!(apply(t, &[("vip", ""), ("paid", "y")], true).contains("\n- Merci, café payé."));
    }

    #[test]
    fn numbers_read_as_javascript_reads_them() {
        assert_eq!(number(""), Some(0.0));
        assert_eq!(number("4.5"), Some(4.5));
        assert_eq!(number("-1e3"), Some(-1000.0));
        assert_eq!(number(".5"), Some(0.5));
        assert_eq!(number("0x10"), Some(16.0));
        for s in ["inf", "infinity", "nan", "1.2.3", "2026-11-30", "e5", "."] {
            assert_eq!(number(s), None, "{s:?}");
        }
    }

    // --- In the engine: a document that opts in chooses its text when it is parsed. ---------

    fn parse_with(src: &str, files: &[(&str, &str)], vars: &[(&str, &str)]) -> Document {
        let map: std::collections::HashMap<String, String> =
            files.iter().map(|&(k, v)| (k.to_string(), v.to_string())).collect();
        let resolver = move |key: &str| -> Option<String> { map.get(key).cloned() };
        let reg = super::super::testkit::registry();
        let options = ParseOptions {
            path: "t.self".into(),
            resolver: Some(&resolver),
            plugins: Some(&reg),
            vars: row(vars),
            ..ParseOptions::default()
        };
        crate::parse(src, &options)
    }

    fn text_of(nodes: &[Node]) -> String {
        nodes.iter().map(Node::text_content).collect::<Vec<_>>().join("|")
    }

    /// Text with the spaces that stand for what was left out read as one, as HTML reads them.
    fn squash(s: &str) -> String {
        s.split(' ').filter(|w| !w.is_empty()).collect::<Vec<_>>().join(" ")
    }

    fn diags(d: &Document) -> Vec<String> {
        d.diagnostics.iter().map(crate::Diagnostic::to_fixture_line).collect()
    }

    const FIELDS: &str =
        "~~~ selfscribe\nuse markdown\ninline {{_}} -> var\nset paid no\nset name Ada\n~~~\n";

    #[test]
    fn a_document_with_fields_chooses_from_its_settings_and_the_host() {
        let src = format!(
            "{FIELDS}Dear {{{{name}}}}, {{{{#if paid}}}}thank you.{{{{else}}}}please pay.{{{{/if}}}}\n"
        );
        let d = parse_with(&src, &[], &[]);
        assert_eq!(squash(&text_of(&d.nodes)), "Dear Ada, please pay.");
        // The host's values come first, as for `{{name}}`.
        let d = parse_with(&src, &[], &[("paid", "yes")]);
        assert_eq!(squash(&text_of(&d.nodes)), "Dear Ada, thank you.");
        // Spans still point at what was written.
        let p = &d.nodes[0];
        assert_eq!(&src[p.span.start..p.span.start + 5], "Dear ");
        let thanks =
            p.children.iter().find(|c| c.kind == NodeKind::Text && c.text.contains("thank")).unwrap();
        let at = thanks.span.start + thanks.text.find("thank").unwrap();
        assert_eq!(&src[at..at + 10], "thank you.");
    }

    #[test]
    fn a_plain_document_keeps_its_markers() {
        // No `var` rule: `{{#if}}` is just text, here in a code block.
        let src = "~~~ selfscribe\nuse markdown\nset paid no\n~~~\n```\n{{#if paid}}A{{else}}B{{/if}}\n```\n";
        let d = parse_with(src, &[], &[]);
        assert_eq!(text_of(&d.nodes), "{{#if paid}}A{{else}}B{{/if}}\n");
        let html = crate::render_html(&d).html;
        assert!(html.contains("{{#if paid}}A{{else}}B{{/if}}"), "{html}");
    }

    #[test]
    fn block_branches_keep_a_table_whole_and_lines_numbered_as_written() {
        let src = format!(
            "{FIELDS}| Item | Cost |\n|---|---|\n| Tyres | 300 |\n{{{{#if paid}}}}\n| Paid | yes |\n{{{{else}}}}\n| Due | 300 |\n{{{{/if}}}}\n| Total | 300 |\n\n{{{{#unless paid}}}}\n## Please pay\n{{{{/unless}}}}\n@end\n"
        );
        let d = parse_with(&src, &[], &[]);
        let tables: Vec<&Node> = d.nodes.iter().filter(|n| n.target.as_str() == "table").collect();
        assert_eq!(tables.len(), 1, "{:?}", d.nodes);
        let html = crate::render_html(&d).html;
        assert!(html.contains("Due") && !html.contains("Paid") && !html.contains("{{"), "{html}");
        assert!(html.contains("Please pay</h2>"), "{html}");
        // The problem on the last line is reported on the line it is written on.
        let last = src.lines().count();
        assert_eq!(diags(&d), vec![format!("warning {last}:1 @end without @scope")]);
    }

    #[test]
    fn the_document_own_settings_choose_its_text() {
        let src = "~~~ selfscribe\ninline {{_}} -> var\nset kind posts\n  set  torque   122 N·m\r\nset kind scissor\nset empty\n~~~\n{{#if kind = scissor}}Pit.{{else}}Posts.{{/if}} set nothing here\n";
        let d = parse_with(src, &[], &[]);
        assert_eq!(d.settings.get("kind"), Some("scissor"));
        assert_eq!(squash(&text_of(&d.nodes)), "Pit. set nothing here");
    }

    #[test]
    fn an_included_body_chooses_with_the_including_document() {
        let src = format!("{FIELDS}!include part.self\n")
            .replace("~~~\n!include", "line !include _ -> include\n~~~\n!include");
        let d = parse_with(&src, &[("part.self", "{{#if paid}}Paid.{{else}}Due.{{/if}}\n")], &[]);
        assert_eq!(squash(&text_of(&d.nodes)), "Due.");
        let d = parse_with(&src, &[("part.self", "x\n{{#if paid}}\ny\n{{/if}}\n@end\n")], &[]);
        assert_eq!(diags(&d), vec!["warning part.self:5:1 @end without @scope".to_string()]);
    }
}
