//! Line model, escapes and body directives (01 §3-4, D1, D5, D6, D30).

use crate::rules::kernel;
use crate::span::Span;
use crate::sstr::Str;

/// One body line, measured once.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) struct LineRec {
    /// Index in the file's body line table.
    pub idx: usize,
    /// Line content without terminator (D1).
    pub span: Span,
    /// Content start after leading spaces and tabs.
    pub indent_end: usize,
    /// Content end after trailing spaces and tabs are removed.
    pub trim_end: usize,
    /// Indent level: tabs + floor(spaces / indent), over the whole leading whitespace (D30).
    pub level: u32,
    /// Only spaces and tabs.
    pub blank: bool,
    /// The subject contains a backslash (so it may contain escapes).
    pub backslash: bool,
}

impl LineRec {
    /// The text rules match against: after indentation, trailing whitespace removed (D32).
    pub fn subject(&self) -> Span {
        Span::new(self.indent_end, self.trim_end)
    }
}

/// Measures every line of `src` from byte `start` on.
pub(crate) fn build_lines(src: &str, start: usize, indent: u32) -> Vec<LineRec> {
    let indent = indent.max(1);
    let rest = src.get(start..).unwrap_or("");
    let bytes = src.as_bytes();
    let mut out = Vec::with_capacity(rest.bytes().filter(|&b| b == b'\n').count() + 1);
    for (idx, (span, _)) in kernel::lines(rest).enumerate() {
        let span = Span::new(span.start + start, span.end + start);
        let (mut tabs, mut spaces) = (0u32, 0u32);
        let mut p = span.start;
        while p < span.end {
            match bytes.get(p) {
                Some(b'\t') => tabs = tabs.saturating_add(1),
                Some(b' ') => spaces = spaces.saturating_add(1),
                _ => break,
            }
            p += 1;
        }
        let indent_end = p;
        let mut e = span.end;
        while e > indent_end && matches!(bytes.get(e - 1), Some(b' ' | b'\t')) {
            e -= 1;
        }
        let backslash = bytes.get(indent_end..e).is_some_and(|s| s.contains(&b'\\'));
        out.push(LineRec {
            idx,
            span,
            indent_end,
            trim_end: e,
            level: tabs.saturating_add(spaces / indent),
            blank: indent_end == e,
            backslash,
        });
    }
    out
}

/// Mask value of an escaping backslash.
pub(crate) const MASK_BS: u8 = 1;
/// Mask value of an escaped character.
pub(crate) const MASK_ESC: u8 = 2;

/// A line's text with its escape mask (D5). Offsets are absolute source offsets.
#[derive(Debug)]
pub(crate) struct LineCtx<'s> {
    pub src: &'s str,
    /// Start of the line content.
    pub base: usize,
    /// End of the line content.
    pub end: usize,
    /// One byte per content byte: 0, [`MASK_BS`] or [`MASK_ESC`]. Empty when the line has no
    /// escapes.
    mask: Vec<u8>,
    /// Identity for per-line caches in the inline pass.
    pub gen: u32,
    /// The line belongs to the main document (escape decorations are recorded).
    pub main: bool,
}

impl<'s> LineCtx<'s> {
    /// A context for the content `span` of a line.
    pub fn new(src: &'s str, span: Span, backslash: bool, gen: u32, main: bool) -> Self {
        let mut mask = Vec::new();
        if backslash {
            let bytes = src.as_bytes().get(span.start..span.end).unwrap_or(&[]);
            mask = vec![0u8; bytes.len()];
            let mut i = 0;
            while i < bytes.len() {
                let is_escape =
                    bytes.get(i) == Some(&b'\\') && bytes.get(i + 1).is_some_and(u8::is_ascii_punctuation);
                if is_escape {
                    if let Some(m) = mask.get_mut(i) {
                        *m = MASK_BS;
                    }
                    if let Some(m) = mask.get_mut(i + 1) {
                        *m = MASK_ESC;
                    }
                    i += 2;
                } else {
                    i += 1;
                }
            }
        }
        LineCtx { src, base: span.start, end: span.end, mask, gen, main }
    }

    /// The escape role of the byte at `abs`.
    pub fn mask_at(&self, abs: usize) -> u8 {
        if self.mask.is_empty() {
            return 0;
        }
        abs.checked_sub(self.base).and_then(|i| self.mask.get(i)).copied().unwrap_or(0)
    }

    /// True when no byte in `[a, b)` is an escape or an escaped character.
    pub fn clean(&self, a: usize, b: usize) -> bool {
        if self.mask.is_empty() {
            return true;
        }
        let (Some(x), Some(y)) = (a.checked_sub(self.base), b.checked_sub(self.base)) else {
            return true;
        };
        match self.mask.get(x..y) {
            Some(m) => m.iter().all(|&v| v == 0),
            None => true,
        }
    }

    /// Source text of `[a, b)`, or empty when out of range.
    pub fn str(&self, a: usize, b: usize) -> &'s str {
        self.src.get(a..b).unwrap_or("")
    }

    /// The byte at `abs`.
    pub fn byte(&self, abs: usize) -> Option<u8> {
        self.src.as_bytes().get(abs).copied()
    }

    /// True if the unescaped literal `lit` sits at `pos` and ends at or before `limit`.
    pub fn lit_at(&self, pos: usize, lit: &str, limit: usize) -> bool {
        let end = pos + lit.len();
        end <= limit && self.src.get(pos..end) == Some(lit) && self.clean(pos, end)
    }

    /// The character just before `abs` on this line.
    pub fn char_before(&self, abs: usize) -> Option<char> {
        self.src.get(self.base..abs)?.chars().next_back()
    }

    /// The character starting at `abs` on this line.
    pub fn char_at(&self, abs: usize) -> Option<char> {
        self.src.get(abs..self.end)?.chars().next()
    }

    /// Like [`LineCtx::unescape`] but straight into a [`Str`]: no allocation for short text
    /// without escapes.
    pub fn unescape_str(&self, a: usize, b: usize, esc: &mut Vec<Span>) -> Str {
        if self.mask.is_empty() {
            return Str::copy_from(self.str(a, b));
        }
        Str::from(self.unescape(a, b, esc))
    }

    /// `[a, b)` with escaping backslashes removed (D5). Escapes of the main document are
    /// recorded in `esc` for `self-escape` decorations.
    pub fn unescape(&self, a: usize, b: usize, esc: &mut Vec<Span>) -> String {
        if self.mask.is_empty() {
            return self.str(a, b).to_string();
        }
        let mut out = String::with_capacity(b.saturating_sub(a));
        let mut last = a;
        for p in a..b {
            if self.mask_at(p) == MASK_BS {
                out.push_str(self.str(last, p));
                if self.main {
                    esc.push(Span::new(p, p + 1));
                }
                last = p + 1;
            }
        }
        out.push_str(self.str(last, b));
        out
    }
}

/// Length of the UTF-8 sequence starting with byte `b`.
pub(crate) const fn utf8_len(b: u8) -> usize {
    if b < 0x80 {
        1
    } else if b >= 0xF0 {
        4
    } else if b >= 0xE0 {
        3
    } else if b >= 0xC0 {
        2
    } else {
        1
    }
}

/// Letter, digit or `_`: the boundary class of `bound` and `word` rules (D36).
pub(crate) fn is_word_char(c: char) -> bool {
    c.is_alphanumeric() || c == '_'
}

/// Shrinks `span` past leading and trailing spaces and tabs.
pub(crate) fn trim_span(src: &str, span: Span) -> Span {
    let bytes = src.as_bytes();
    let (mut a, mut b) = (span.start, span.end);
    while a < b && matches!(bytes.get(a), Some(b' ' | b'\t')) {
        a += 1;
    }
    while b > a && matches!(bytes.get(b - 1), Some(b' ' | b'\t')) {
        b -= 1;
    }
    Span::new(a, b)
}

/// A body directive line (D6).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Directive<'s> {
    Scope(&'s str),
    End,
}

/// Recognises `@scope NAME` and `@end` in a line's subject (D6).
pub(crate) fn directive(subject: &str) -> Option<Directive<'_>> {
    if subject == "@end" {
        return Some(Directive::End);
    }
    let rest = subject.strip_prefix("@scope")?;
    let name = rest.trim_start_matches(' ');
    if name.len() == rest.len() || name.is_empty() {
        return None;
    }
    name.bytes()
        .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
        .then_some(Directive::Scope(name))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn measures_lines() {
        let src = "a\n\t  b  \r\n   \nc";
        let v = build_lines(src, 0, 2);
        assert_eq!(v.len(), 4);
        assert_eq!(v[1].level, 2);
        assert_eq!(&src[v[1].indent_end..v[1].trim_end], "b");
        assert!(v[2].blank);
        assert_eq!(v[3].idx, 3);
        let v = build_lines(src, 2, 4);
        assert_eq!(v[0].level, 1);
    }

    #[test]
    fn escape_mask() {
        let src = r"a\*b\\c\x";
        let lc = LineCtx::new(src, Span::new(0, src.len()), true, 1, true);
        assert_eq!(lc.mask_at(1), MASK_BS);
        assert_eq!(lc.mask_at(2), MASK_ESC);
        assert_eq!(lc.mask_at(4), MASK_BS);
        assert_eq!(lc.mask_at(5), MASK_ESC);
        assert_eq!(lc.mask_at(7), 0);
        let mut esc = Vec::new();
        assert_eq!(lc.unescape(0, src.len(), &mut esc), r"a*b\c\x");
        assert_eq!(esc, vec![Span::new(1, 2), Span::new(4, 5)]);
        assert!(!lc.clean(0, 3));
        assert!(lc.clean(6, 9));
    }

    #[test]
    fn directives() {
        assert_eq!(directive("@end"), Some(Directive::End));
        assert_eq!(directive("@scope  a-b_1"), Some(Directive::Scope("a-b_1")));
        assert_eq!(directive("@scope"), None);
        assert_eq!(directive("@scopes x"), None);
        assert_eq!(directive("@scope a b"), None);
        assert_eq!(directive("@end x"), None);
    }

    #[test]
    fn helpers() {
        assert_eq!(utf8_len(b'a'), 1);
        assert_eq!(utf8_len(0xE2), 3);
        assert!(is_word_char('_') && is_word_char('é') && !is_word_char(':'));
        assert_eq!(trim_span(" \tab \t", Span::new(0, 6)), Span::new(2, 4));
    }
}
