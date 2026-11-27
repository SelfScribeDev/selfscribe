//! Compiling pattern text into `PatElem`s (02 §3, D24-D27). Track A.
//!
//! The input is the pattern as written after whitespace collapse (D11): single unescaped
//! spaces between words, backslash escapes still present.

use super::lex;
use super::{PatElem, Pattern, Where};
use crate::limits::{MAX_PATTERN_LEN, MAX_SLOTS};

/// Numbering state shared by the segments of one pattern (D25).
#[derive(Default)]
struct Numbering {
    max: u8,
    seen: [bool; 10],
    err: Option<String>,
}

impl Numbering {
    fn fail(&mut self, msg: String) {
        if self.err.is_none() {
            self.err = Some(msg);
        }
    }
}

fn flush(lit: &mut String, out: &mut Vec<PatElem>) {
    if !lit.is_empty() {
        out.push(PatElem::Lit(std::mem::take(lit)));
    }
}

/// Compiles one segment (a whole non-block pattern, or a block opening/closing segment).
fn segment(text: &str, block: bool, slot: char, num: &mut Numbering) -> Vec<PatElem> {
    let mut out = Vec::new();
    let mut lit = String::new();
    let mut chars = text.chars().peekable();
    while let Some(c) = chars.next() {
        if c == '\\' {
            lit.push(chars.next().unwrap_or('\\'));
        } else if block && c == ' ' {
            flush(&mut lit, &mut out);
            out.push(PatElem::OptWs);
        } else if c == slot {
            match chars.peek().copied() {
                Some(d @ '1'..='9') => {
                    chars.next();
                    let n = d as u8 - b'0';
                    flush(&mut lit, &mut out);
                    if num.seen.get(n as usize).copied().unwrap_or(false) {
                        num.fail(format!("duplicate slot {n}"));
                    }
                    if let Some(s) = num.seen.get_mut(n as usize) {
                        *s = true;
                    }
                    num.max = num.max.max(n);
                    out.push(PatElem::Slot(n));
                }
                Some('#') => {
                    chars.next();
                    flush(&mut lit, &mut out);
                    out.push(PatElem::Digits);
                }
                Some('0') => lit.push(c),
                _ => {
                    flush(&mut lit, &mut out);
                    let n = num.max.saturating_add(1);
                    if n > MAX_SLOTS {
                        num.fail(format!("more than {MAX_SLOTS} slots in pattern"));
                    } else {
                        if let Some(s) = num.seen.get_mut(n as usize) {
                            *s = true;
                        }
                        num.max = n;
                    }
                    out.push(PatElem::Slot(n.min(MAX_SLOTS)));
                }
            }
        } else {
            lit.push(c);
        }
    }
    flush(&mut lit, &mut out);
    out
}

fn is_slotlike(e: &PatElem) -> bool {
    matches!(e, PatElem::Slot(_) | PatElem::Digits)
}

/// True if two slots have no literal between them (`OptWs` is not a literal).
fn has_adjacent_slots(elems: &[PatElem]) -> bool {
    let mut prev_slot = false;
    for e in elems {
        match e {
            PatElem::OptWs => {}
            e if is_slotlike(e) => {
                if prev_slot {
                    return true;
                }
                prev_slot = true;
            }
            _ => prev_slot = false,
        }
    }
    false
}

fn has_lit(elems: &[PatElem]) -> bool {
    elems.iter().any(|e| matches!(e, PatElem::Lit(_)))
}

/// Priority length (D27): literal characters, a digit slot and a block-segment space count 1.
fn measure(elems: &[PatElem]) -> usize {
    elems
        .iter()
        .map(|e| match e {
            PatElem::Lit(s) => s.chars().count(),
            PatElem::Digits | PatElem::OptWs => 1,
            PatElem::Slot(_) => 0,
        })
        .sum()
}

/// Shape checks for a `word` pattern (D133): at most two one-word slots, at least one
/// literal, no digit slot.
fn word_shape(elems: &[PatElem]) -> Result<(), String> {
    if elems.iter().any(|e| matches!(e, PatElem::Digits)) {
        return Err("word pattern cannot contain the digit slot".to_string());
    }
    let slots = elems.iter().filter(|e| matches!(e, PatElem::Slot(_))).count();
    if slots > 2 {
        return Err("word pattern has at most two slots".to_string());
    }
    if !has_lit(elems) {
        return Err("word pattern needs a literal".to_string());
    }
    Ok(())
}

/// Splits a block pattern at its first whitespace-delimited `...` (D26).
fn split_block(text: &str) -> Option<(&str, &str)> {
    let sep = lex::words(text).into_iter().find(|t| t.text(text) == "...")?;
    let open = text.get(..sep.start)?.trim_end_matches(lex::is_ws);
    let close = text.get(sep.end..)?.trim_start_matches(lex::is_ws);
    Some((open, close))
}

/// Compiles the elements without shape checks. Returns the numbering state for errors.
fn elements(text: &str, block: bool, slot: char) -> Result<(Vec<PatElem>, Vec<PatElem>, Numbering), String> {
    let mut num = Numbering::default();
    if block {
        let (open, close) = split_block(text).ok_or_else(|| "block pattern needs '...'".to_string())?;
        let o = segment(open, true, slot, &mut num);
        let c = segment(close, true, slot, &mut num);
        Ok((o, c, num))
    } else {
        let o = segment(text, false, slot, &mut num);
        Ok((o, Vec::new(), num))
    }
}

/// Compiles `text` as a `where_` pattern with slot character `slot` (02 §3). The error is
/// the diagnostic message (D25, D26).
pub fn compile(text: &str, where_: Where, slot: char) -> Result<Pattern, String> {
    if text.is_empty() {
        return Err("empty pattern".to_string());
    }
    let (open, close, num) = elements(text, where_ == Where::Block, slot)?;
    if where_ == Where::Word {
        word_shape(&open)?;
    }
    if let Some(e) = num.err {
        return Err(e);
    }
    if has_adjacent_slots(&open) || has_adjacent_slots(&close) {
        return Err("adjacent slots in pattern".to_string());
    }
    match where_ {
        Where::Inline => {
            let ok =
                matches!(open.first(), Some(PatElem::Lit(_))) && matches!(open.last(), Some(PatElem::Lit(_)));
            if !ok {
                return Err("inline pattern must start and end with a literal".to_string());
            }
        }
        Where::Block => {
            if !has_lit(&open) || !has_lit(&close) {
                return Err("block pattern needs an opening and a closing literal".to_string());
            }
        }
        Where::Line | Where::Word => {}
    }
    let len = measure(&open) + measure(&close);
    if len > MAX_PATTERN_LEN {
        return Err(format!("pattern longer than {MAX_PATTERN_LEN} characters"));
    }
    Ok(Pattern { open, close, source: text.to_string(), len, slot_char: slot })
}

/// Compiles an `off` argument for comparison with [`Pattern::same_shape`] (D13): no shape
/// checks; `None` if the text cannot be a pattern of that kind.
pub fn compile_loose(text: &str, block: bool, slot: char) -> Option<Pattern> {
    if text.is_empty() {
        return None;
    }
    let (open, close, num) = elements(text, block, slot).ok()?;
    if num.err.is_some() {
        return None;
    }
    let len = measure(&open) + measure(&close);
    Some(Pattern { open, close, source: text.to_string(), len, slot_char: slot })
}

#[cfg(test)]
mod tests {
    use super::*;
    use PatElem::{Digits, Lit, OptWs, Slot};

    fn lit(s: &str) -> PatElem {
        Lit(s.to_string())
    }

    #[test]
    fn inline_and_numbering() {
        let p = compile("**_**", Where::Inline, '_').unwrap();
        assert_eq!(p.open, vec![lit("**"), Slot(1), lit("**")]);
        assert_eq!(p.len, 4);
        let p = compile("(_2:_1)", Where::Inline, '_').unwrap();
        assert_eq!(p.open, vec![lit("("), Slot(2), lit(":"), Slot(1), lit(")")]);
        let p = compile("[_](_)", Where::Inline, '_').unwrap();
        assert_eq!(p.slots(), vec![1, 2]);
        let p = compile("<_3>_", Where::Line, '_').unwrap();
        assert_eq!(p.slots(), vec![3, 4]);
    }

    #[test]
    fn escapes_digit_slot_and_zero() {
        let p = compile(r"\_$\_", Where::Inline, '$').unwrap();
        assert_eq!(p.open, vec![lit("_"), Slot(1), lit("_")]);
        let p = compile("_#. _", Where::Line, '_').unwrap();
        assert_eq!(p.open, vec![Digits, lit(". "), Slot(1)]);
        assert_eq!(p.len, 3);
        let p = compile("(_0_)", Where::Inline, '_').unwrap();
        assert_eq!(p.open, vec![lit("(_0"), Slot(1), lit(")")]);
        let p = compile(r"<\-_\->", Where::Inline, '_').unwrap();
        assert_eq!(p.open, vec![lit("<-"), Slot(1), lit("->")]);
        let p = compile(r"a\ \ b _", Where::Line, '_').unwrap();
        assert_eq!(p.open, vec![lit("a  b "), Slot(1)]);
        let p = compile("x\\", Where::Word, '_').unwrap();
        assert_eq!(p.open, vec![lit("x\\")]);
    }

    #[test]
    fn block_segments() {
        let p = compile("``` _ ... ```", Where::Block, '_').unwrap();
        assert_eq!(p.open, vec![lit("```"), OptWs, Slot(1)]);
        assert_eq!(p.close, vec![lit("```")]);
        assert_eq!(p.len, 7);
        let p = compile("::: _ ... :::", Where::Block, '_').unwrap();
        assert_eq!(p.slots(), vec![1]);
        let p = compile("<!-- ... -->", Where::Block, '_').unwrap();
        assert_eq!(p.open, vec![lit("<!--")]);
        let p = compile("[quote=_] ... [/quote]", Where::Block, '_').unwrap();
        assert_eq!(p.open, vec![lit("[quote="), Slot(1), lit("]")]);
        // `...` is literal outside block patterns.
        let p = compile("a ... b", Where::Line, '_').unwrap();
        assert_eq!(p.open, vec![lit("a ... b")]);
    }

    #[test]
    fn errors() {
        let e = |t, w| compile(t, w, '_').unwrap_err();
        assert_eq!(e("_x_", Where::Inline), "inline pattern must start and end with a literal");
        assert_eq!(e("*__*", Where::Inline), "adjacent slots in pattern");
        assert_eq!(e("_", Where::Word), "word pattern needs a literal");
        assert_eq!(e("_#", Where::Word), "word pattern cannot contain the digit slot");
        assert_eq!(e("a_b_c_d", Where::Word), "word pattern has at most two slots");
        assert_eq!(e("@__", Where::Word), "adjacent slots in pattern");
        assert_eq!(e("<<< >>>", Where::Block), "block pattern needs '...'");
        assert_eq!(e("... x", Where::Block), "block pattern needs an opening and a closing literal");
        assert_eq!(e("x _ ... _", Where::Block), "block pattern needs an opening and a closing literal");
        assert_eq!(e("(_1:_1)", Where::Inline), "duplicate slot 1");
        assert_eq!(e("", Where::Line), "empty pattern");
        assert_eq!(e("a_b_c_d_e_f_g_h_i_j_k", Where::Line), "more than 9 slots in pattern");
        assert_eq!(e("_9x_", Where::Line), "more than 9 slots in pattern");
        let long = "x".repeat(257);
        assert_eq!(e(&long, Where::Word), "pattern longer than 256 characters");
        assert!(compile(&"x".repeat(256), Where::Word, '_').is_ok());
    }

    #[test]
    fn word_slots() {
        let p = compile("@_", Where::Word, '_').unwrap();
        assert_eq!(p.open, vec![lit("@"), Slot(1)]);
        assert_eq!(p.len, 1);
        let p = compile("_%", Where::Word, '_').unwrap();
        assert_eq!(p.open, vec![Slot(1), lit("%")]);
        let p = compile("#_/_", Where::Word, '_').unwrap();
        assert_eq!(p.slots(), vec![1, 2]);
        assert_eq!(p.len, 2);
        let p = compile("#$", Where::Word, '$').unwrap();
        assert_eq!(p.open, vec![lit("#"), Slot(1)]);
    }

    #[test]
    fn line_shapes() {
        assert!(compile("_", Where::Line, '_').is_ok());
        assert!(compile("---", Where::Line, '_').is_ok());
        assert!(compile("_ _", Where::Line, '_').is_ok());
        assert_eq!(compile("_ _ ... x", Where::Block, '_').unwrap_err(), "adjacent slots in pattern");
    }

    #[test]
    fn loose_for_off() {
        let a = compile_loose("**$**", false, '$').unwrap();
        let b = compile("**_**", Where::Inline, '_').unwrap();
        assert!(a.same_shape(&b));
        assert!(compile_loose("_x_", false, '_').is_some());
        assert!(compile_loose("a", true, '_').is_none());
        assert!(compile_loose("(_1:_1)", false, '_').is_none());
        assert!(compile_loose("", false, '_').is_none());
    }
}
