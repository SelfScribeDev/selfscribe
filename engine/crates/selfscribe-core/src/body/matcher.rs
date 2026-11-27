//! Whole-line matching for `line` rules and `block` segments (D32, D33).

use super::index::CElem;
use super::text::{is_word_char, LineCtx};
use crate::span::Span;

/// Literal ranges of one line match, without allocating for the usual handful.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub(crate) struct Lits {
    inline: [Span; 6],
    n: usize,
    spill: Vec<Span>,
}

impl Lits {
    /// Appends a range.
    pub fn push(&mut self, s: Span) {
        match self.inline.get_mut(self.n) {
            Some(slot) => *slot = s,
            None => self.spill.push(s),
        }
        self.n += 1;
    }

    /// The ranges in order.
    pub fn iter(&self) -> impl Iterator<Item = Span> + '_ {
        self.inline.iter().take(self.n).copied().chain(self.spill.iter().copied())
    }
}

/// Captured slots and matched literal ranges of one match.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub(crate) struct Caps {
    /// Slot `n` at index `n` (1..=9), untrimmed.
    pub slots: [Option<Span>; 10],
    /// Literal and digit-slot ranges, in pattern order (dropped delimiters, D50).
    pub lits: Lits,
}

impl Caps {
    /// Records slot `n`.
    pub fn set(&mut self, n: u8, span: Span) {
        if let Some(s) = self.slots.get_mut(n as usize) {
            *s = Some(span);
        }
    }

    /// Slot `n`, if the pattern has it.
    pub fn slot(&self, n: u8) -> Option<Span> {
        self.slots.get(n as usize).copied().flatten()
    }
}

/// First unescaped occurrence of `lit` in `[from, limit)`.
pub(crate) fn find_lit(lc: &LineCtx<'_>, lit: &str, from: usize, limit: usize) -> Option<usize> {
    let hay = lc.src.get(from..limit)?;
    let step = lit.chars().next().map_or(1, char::len_utf8);
    let mut off = 0usize;
    loop {
        let i = hay.get(off..)?.find(lit)?;
        let at = from + off + i;
        if lc.clean(at, at + lit.len()) {
            return Some(at);
        }
        off += i + step;
    }
}

/// A character a word slot may hold between its ends (D133).
fn word_inner(c: char) -> bool {
    is_word_char(c) || matches!(c, '-' | '.' | ':' | '/')
}

/// End of a one-word slot starting at `from` (D133). The word starts and ends with a letter,
/// digit or `_` and may hold `-`, `.`, `:` and `/` between them; escaped characters end it.
/// Followed by literal `next`, the slot stops at the first place in the word where `next`
/// matches after a letter, digit or `_`; otherwise it takes the whole word.
pub(crate) fn word_slot_end(
    lc: &LineCtx<'_>,
    from: usize,
    limit: usize,
    next: Option<&str>,
) -> Option<usize> {
    let mut pos = from;
    let mut word_end = from;
    while pos < limit {
        if pos > from && word_end == pos {
            if let Some(lit) = next {
                if lc.lit_at(pos, lit, limit) {
                    return Some(pos);
                }
            }
        }
        let Some(c) = lc.char_at(pos) else { break };
        let ok = if pos == from { is_word_char(c) } else { word_inner(c) };
        if !ok || lc.mask_at(pos) != 0 {
            break;
        }
        pos += c.len_utf8();
        if is_word_char(c) {
            word_end = pos;
        }
    }
    match next {
        Some(lit) => (word_end == pos && pos > from && lc.lit_at(pos, lit, limit)).then_some(pos),
        None => (word_end > from).then_some(word_end),
    }
}

/// End of a URL slot starting at `from` (D141): everything up to a space or `<`, `>`, `"`, a
/// backtick or an escaped character, less what ends a sentence (`.`, `,`, `;`, `:`, `!`, `?`,
/// `'`, `*`, `_`, `~`) and a closing `)` or `]` with no opening one in the URL. A slot followed
/// by literal `next` stops where `next` first matches. It starts with a letter, digit or `_`.
pub(crate) fn url_slot_end(lc: &LineCtx<'_>, from: usize, limit: usize, next: Option<&str>) -> Option<usize> {
    if !lc.char_at(from).is_some_and(is_word_char) {
        return None;
    }
    let mut pos = from;
    while pos < limit {
        if pos > from {
            if let Some(lit) = next {
                if lc.lit_at(pos, lit, limit) {
                    return Some(pos);
                }
            }
        }
        let Some(c) = lc.char_at(pos) else { break };
        if c.is_whitespace() || matches!(c, '<' | '>' | '"' | '`') || lc.mask_at(pos) != 0 {
            break;
        }
        pos += c.len_utf8();
    }
    if next.is_some() {
        return None;
    }
    // Trailing punctuation and unbalanced closers stay outside, as in prose.
    let mut end = pos;
    loop {
        let s = lc.str(from, end);
        let Some(c) = s.chars().next_back() else { break };
        let unbalanced =
            |open: char, close: char| c == close && s.matches(close).count() > s.matches(open).count();
        if matches!(c, '.' | ',' | ';' | ':' | '!' | '?' | '\'' | '*' | '_' | '~')
            || unbalanced('(', ')')
            || unbalanced('[', ']')
        {
            end -= c.len_utf8();
        } else {
            break;
        }
    }
    (end > from).then_some(end)
}

/// First ASCII digit in `[from, limit)`.
pub(crate) fn find_digit(lc: &LineCtx<'_>, from: usize, limit: usize) -> Option<usize> {
    let bytes = lc.src.as_bytes().get(from..limit)?;
    bytes.iter().position(u8::is_ascii_digit).map(|i| from + i)
}

/// End of the run of ASCII digits starting at `from`.
pub(crate) fn digits_end(lc: &LineCtx<'_>, from: usize, limit: usize) -> usize {
    let mut p = from;
    while p < limit && lc.byte(p).is_some_and(|b| b.is_ascii_digit()) {
        p += 1;
    }
    p
}

fn skip_ws(lc: &LineCtx<'_>, from: usize, limit: usize) -> usize {
    let mut p = from;
    while p < limit && matches!(lc.byte(p), Some(b' ' | b'\t')) {
        p += 1;
    }
    p
}

/// Matches `elems` against the whole of `subj`, anchored at both ends (D32). Middle slots
/// are non-greedy up to the next literal (first occurrence); a trailing literal must sit at
/// the very end; a trailing slot takes the rest. `OptWs` matches zero or more spaces/tabs
/// (block segments, D33). Escaped characters never match literals (D5).
pub(crate) fn match_whole(elems: &[CElem<'_>], lc: &LineCtx<'_>, subj: Span) -> Option<Caps> {
    let last = elems.len().checked_sub(1)?;
    if let Some(CElem::Lit { text, .. }) = elems.first() {
        if lc.byte(subj.start) != text.as_bytes().first().copied() || subj.is_empty() {
            return None;
        }
    }
    let mut caps = Caps::default();
    let mut pos = subj.start;
    let mut pending: Option<(u8, usize)> = None;
    for (k, e) in elems.iter().enumerate() {
        match *e {
            CElem::Lit { text, .. } => {
                let at = if let Some((n, s)) = pending.take() {
                    let at = if k == last {
                        let at = subj.end.checked_sub(text.len())?;
                        if at < pos || !lc.lit_at(at, text, subj.end) {
                            return None;
                        }
                        at
                    } else {
                        find_lit(lc, text, pos, subj.end)?
                    };
                    caps.set(n, Span::new(s, at));
                    at
                } else {
                    if !lc.lit_at(pos, text, subj.end) {
                        return None;
                    }
                    pos
                };
                caps.lits.push(Span::new(at, at + text.len()));
                pos = at + text.len();
            }
            CElem::Slot(n) => {
                if let Some((m, s)) = pending {
                    caps.set(m, Span::empty(s));
                }
                pending = Some((n, pos));
            }
            CElem::Digits => {
                let start = match pending.take() {
                    Some((n, s)) => {
                        let d = find_digit(lc, pos, subj.end)?;
                        caps.set(n, Span::new(s, d));
                        d
                    }
                    None => pos,
                };
                let end = digits_end(lc, start, subj.end);
                if end == start {
                    return None;
                }
                // The first digit slot is slot 0, for attributes that read it (D141).
                if caps.slot(0).is_none() {
                    caps.set(0, Span::new(start, end));
                }
                caps.lits.push(Span::new(start, end));
                pos = end;
            }
            CElem::OptWs => {
                if pending.is_none() {
                    pos = skip_ws(lc, pos, subj.end);
                }
            }
        }
    }
    match pending {
        Some((n, s)) => caps.set(n, Span::new(s, subj.end)),
        None if pos != subj.end => return None,
        None => {}
    }
    Some(caps)
}

/// Matches an all-literal segment as a prefix of `subj`; returns its end and literal ranges.
pub(crate) fn match_prefix(elems: &[CElem<'_>], lc: &LineCtx<'_>, subj: Span) -> Option<(usize, Vec<Span>)> {
    let mut pos = subj.start;
    let mut lits = Vec::new();
    for e in elems {
        match *e {
            CElem::Lit { text, .. } => {
                if !lc.lit_at(pos, text, subj.end) {
                    return None;
                }
                lits.push(Span::new(pos, pos + text.len()));
                pos += text.len();
            }
            CElem::OptWs => pos = skip_ws(lc, pos, subj.end),
            CElem::Slot(_) | CElem::Digits => return None,
        }
    }
    Some((pos, lits))
}

/// Matches an all-literal segment as a suffix of `subj`; returns its start and literal ranges.
pub(crate) fn match_suffix(elems: &[CElem<'_>], lc: &LineCtx<'_>, subj: Span) -> Option<(usize, Vec<Span>)> {
    let mut pos = subj.end;
    let mut lits = Vec::new();
    for e in elems.iter().rev() {
        match *e {
            CElem::Lit { text, .. } => {
                let at = pos.checked_sub(text.len()).filter(|&a| a >= subj.start)?;
                if !lc.lit_at(at, text, pos) {
                    return None;
                }
                lits.push(Span::new(at, pos));
                pos = at;
            }
            CElem::OptWs => {
                while pos > subj.start && matches!(lc.byte(pos - 1), Some(b' ' | b'\t')) {
                    pos -= 1;
                }
            }
            CElem::Slot(_) | CElem::Digits => return None,
        }
    }
    lits.reverse();
    Some((pos, lits))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn lit(text: &str) -> CElem<'_> {
        CElem::Lit { id: 0, text, run: false }
    }

    fn ctx(s: &str) -> LineCtx<'_> {
        LineCtx::new(s, Span::new(0, s.len()), s.contains('\\'), 1, false)
    }

    fn whole<'s>(elems: &[CElem<'_>], s: &'s str) -> Option<Vec<&'s str>> {
        let lc = ctx(s);
        let caps = match_whole(elems, &lc, Span::new(0, s.len()))?;
        Some(caps.slots.iter().flatten().map(|sp| &s[sp.start..sp.end]).collect())
    }

    #[test]
    fn anchored_both_ends() {
        let row = [lit("| "), CElem::Slot(1), lit(" |")];
        assert_eq!(whole(&row, "| a | b |"), Some(vec!["a | b"]));
        assert_eq!(whole(&row, "| a | trailing"), None);
        assert_eq!(whole(&row, "|  |"), Some(vec![""]));
        let hr = [lit("---")];
        assert_eq!(whole(&hr, "---"), Some(vec![]));
        assert_eq!(whole(&hr, "--- x"), None);
    }

    #[test]
    fn middle_slot_is_non_greedy() {
        let p = [CElem::Slot(1), lit(" = "), CElem::Slot(2)];
        assert_eq!(whole(&p, "a = b = c"), Some(vec!["a", "b = c"]));
    }

    #[test]
    fn digits_and_escapes() {
        let ol = [CElem::Digits, lit(". "), CElem::Slot(1)];
        // Slot 0 holds the digit slot's digits (D141).
        assert_eq!(whole(&ol, "10. ten"), Some(vec!["10", "ten"]));
        assert_eq!(whole(&ol, "3.no"), None);
        let h = [lit("# "), CElem::Slot(1)];
        assert_eq!(whole(&h, r"\# x"), None);
    }

    #[test]
    fn optional_whitespace() {
        let fence = [lit("```"), CElem::OptWs, CElem::Slot(1)];
        assert_eq!(whole(&fence, "```js"), Some(vec!["js"]));
        assert_eq!(whole(&fence, "``` js"), Some(vec!["js"]));
        assert_eq!(whole(&fence, "```"), Some(vec![""]));
        let mer = [lit("```"), CElem::OptWs, lit("mermaid")];
        assert_eq!(whole(&mer, "```mermaid"), Some(vec![]));
        assert_eq!(whole(&mer, "```  mermaid"), Some(vec![]));
    }

    #[test]
    fn prefix_and_suffix() {
        let s = "$$ x $$";
        let lc = ctx(s);
        let open = [lit("$$")];
        assert_eq!(match_prefix(&open, &lc, Span::new(0, 7)).map(|x| x.0), Some(2));
        assert_eq!(match_suffix(&open, &lc, Span::new(0, 7)).map(|x| x.0), Some(5));
        let lc2 = ctx(r"\$$ x $$");
        assert_eq!(match_prefix(&open, &lc2, Span::new(0, 8)), None);
    }

    #[test]
    fn find_skips_escaped() {
        let s = r"a\*b*";
        let lc = ctx(s);
        assert_eq!(find_lit(&lc, "*", 0, s.len()), Some(4));
        assert_eq!(find_digit(&lc, 0, s.len()), None);
    }
}
