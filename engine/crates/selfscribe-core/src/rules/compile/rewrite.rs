//! The template lines under a `rewrite block` rule (D255).
//!
//! ```text
//! rewrite block ``` pipeline ... ``` -> flow
//!   line  _1 > _2   ->  _1 -> _2 moving
//!   first           ->  set direction=LR
//! ```
//!
//! A template is everything after the arrow, trimmed, a `#` included: the target's language
//! may need any character. Only the slot character followed by `1`..`9` or `#` is replaced,
//! and only when the pattern has that slot; there are no backslash escapes, so LaTeX and TikZ
//! templates are written as they are.

use super::{LineCtx, Pos};
use crate::diag::Severity;
use crate::limits::MAX_REWRITE_LINES;
use crate::rules::lex::{self, Track};
use crate::rules::{pattern, Rewrite, RewriteLine, TPart, Where};
use crate::span::Span;

/// The templates of one rewrite, with what the compiler reports and decorates.
pub(super) struct Parsed {
    pub rewrite: Rewrite,
    pub diags: Vec<(Pos, Severity, String)>,
    pub decos: Vec<(Span, &'static str)>,
}

/// Reads the template lines `keys` (the indented lines after the `rewrite` line).
pub(super) fn templates(keys: &[LineCtx<'_>], slot: char) -> Parsed {
    let mut p = Parsed { rewrite: Rewrite::default(), diags: Vec::new(), decos: Vec::new() };
    let mut count = 0usize;
    let mut warned = false;
    for lc in keys {
        let start = lc.text.len() - lc.text.trim_start_matches(lex::is_ws).len();
        if lex::is_comment_line(lc.text) {
            p.decos.push((lc.span(start, lc.text.len()), "self-rb-comment"));
            continue;
        }
        let lx = lex::lex(lc.text, Track::AfterArrow);
        let Some(&kw) = lx.toks.first() else { continue };
        let pos = lc.pos(kw);
        let word = kw.text(lc.text);
        if !matches!(word, "line" | "first" | "last") {
            p.diags.push((
                pos,
                Severity::Error,
                format!("unknown rewrite line '{word}': write line, first or last"),
            ));
            continue;
        }
        p.decos.push((pos.span, "self-rb-modifier"));
        let (Some(arrow), Some(a)) = (lx.arrow, lx.arrow.and_then(|i| lx.toks.get(i))) else {
            p.diags.push((pos, Severity::Error, "missing '->' in rewrite line".to_string()));
            continue;
        };
        if count >= MAX_REWRITE_LINES {
            if !warned {
                warned = true;
                let msg = format!("more than {MAX_REWRITE_LINES} rewrite lines; the rest are ignored");
                p.diags.push((pos, Severity::Warning, msg));
            }
            continue;
        }
        let pat = lx.toks.get(1..arrow).unwrap_or(&[]);
        let compiled = if word == "line" {
            if pat.is_empty() {
                p.diags.push((pos, Severity::Error, "empty pattern".to_string()));
                continue;
            }
            match pattern::compile(&lex::join(lc.text, pat), Where::Line, slot) {
                Ok(pt) => Some(pt),
                Err(msg) => {
                    p.diags.push((pos, Severity::Error, msg));
                    continue;
                }
            }
        } else {
            if !pat.is_empty() {
                p.diags.push((
                    pos,
                    Severity::Error,
                    format!("'{word}' takes no pattern: write {word} -> TEXT"),
                ));
                continue;
            }
            None
        };
        if let (Some(f), Some(l)) = (pat.first(), pat.last()) {
            p.decos.push((lc.span(f.start, l.end), "self-rb-pattern"));
            for t in pat {
                for (s, e) in super::build::slot_spans(t.text(lc.text), slot) {
                    p.decos.push((lc.span(t.start + s, t.start + e), "self-rb-slot"));
                }
            }
        }
        p.decos.push((lc.span(a.start, a.end), "self-rb-arrow"));
        let raw = lc.text.get(a.end..).unwrap_or("");
        let lead = raw.len() - raw.trim_start_matches(lex::is_ws).len();
        let text = raw.trim_matches(lex::is_ws);
        let at = a.end + lead;
        if !text.is_empty() {
            p.decos.push((lc.span(at, at + text.len()), "self-rb-attr"));
        }
        let (slots, digits) =
            compiled.as_ref().map_or((Vec::new(), false), |pt| (pt.slots(), pt.has_digits()));
        let (parts, refs, missing) = template(text, slot, &slots, digits);
        for (s, e) in refs {
            p.decos.push((lc.span(at + s, at + e), "self-rb-slot"));
        }
        for m in missing {
            p.diags.push((pos, Severity::Warning, format!("slot {m} not in pattern")));
        }
        count += 1;
        match (word, compiled) {
            ("line", Some(pattern)) => p.rewrite.lines.push(RewriteLine { pattern, template: parts }),
            ("first", _) => p.rewrite.first.push(parts),
            _ => p.rewrite.last.push(parts),
        }
    }
    p
}

/// Splits a template into literal text and slot references. Returns the parts, the byte
/// ranges of the references, and the references written that the pattern does not have
/// (those stay literal text).
fn template(
    text: &str,
    slot: char,
    slots: &[u8],
    digits: bool,
) -> (Vec<TPart>, Vec<(usize, usize)>, Vec<String>) {
    let mut parts = Vec::new();
    let mut refs = Vec::new();
    let mut missing = Vec::new();
    let mut lit = String::new();
    let mut it = text.char_indices().peekable();
    while let Some((i, c)) = it.next() {
        if c == slot {
            if let Some(&(j, d)) = it.peek() {
                let n = match d {
                    '1'..='9' => Some(d as u8 - b'0'),
                    '#' => Some(0),
                    _ => None,
                };
                if let Some(n) = n {
                    it.next();
                    let have = if n == 0 { digits } else { slots.contains(&n) };
                    if have {
                        if !lit.is_empty() {
                            parts.push(TPart::Lit(std::mem::take(&mut lit)));
                        }
                        parts.push(TPart::Slot(n));
                        refs.push((i, j + d.len_utf8()));
                    } else {
                        missing.push(format!("{c}{d}"));
                        lit.push(c);
                        lit.push(d);
                    }
                    continue;
                }
            }
        }
        lit.push(c);
    }
    if !lit.is_empty() {
        parts.push(TPart::Lit(lit));
    }
    (parts, refs, missing)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn templates_keep_backslashes_and_unknown_slots() {
        let (parts, refs, missing) = template(r"\frac{_1}{_2} x_3 _#", '_', &[1, 2], false);
        assert_eq!(
            parts,
            vec![
                TPart::Lit(r"\frac{".into()),
                TPart::Slot(1),
                TPart::Lit("}{".into()),
                TPart::Slot(2),
                TPart::Lit("} x_3 _#".into()),
            ]
        );
        assert_eq!(refs, vec![(6, 8), (10, 12)]);
        assert_eq!(missing, vec!["_3".to_string(), "_#".to_string()]);
    }

    #[test]
    fn other_slot_character() {
        let (parts, _, missing) = template("x_1 = @1", '@', &[1], false);
        assert_eq!(parts, vec![TPart::Lit("x_1 = ".into()), TPart::Slot(1)]);
        assert_eq!(missing, Vec::<String>::new());
    }
}
