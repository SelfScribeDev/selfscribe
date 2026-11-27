//! Stage 1: find the rules block and the body (01 §1, D2, D3).
//!
//! Shared by the rules phase (main document, imports) and the body parser (includes).

use crate::span::Span;

/// Result of splitting a file into rules block and body.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct KernelSplit {
    /// The opening fence line (content only, no terminator), if a closed rules block exists.
    pub open_fence: Option<Span>,
    /// The closing fence line (content only), if a closed rules block exists.
    pub close_fence: Option<Span>,
    /// Bytes between the fences: from the start of the line after the opening fence to the
    /// start of the closing fence line.
    pub rules: Option<Span>,
    /// True when an opening fence was found but never closed (D3). Then there is no rules
    /// block and the whole file is body.
    pub unclosed: bool,
    /// The opening fence line when `unclosed`, for the diagnostic.
    pub unclosed_fence: Option<Span>,
    /// Byte offset where the body starts.
    pub body_start: usize,
}

impl KernelSplit {
    /// True when the file has a (closed) rules block.
    pub fn has_block(&self) -> bool {
        self.rules.is_some()
    }

    /// The whole rules block including fences.
    pub fn block_span(&self) -> Option<Span> {
        Some(self.open_fence?.cover(self.close_fence?))
    }
}

/// Iterates lines as `(content_span, next_line_start)`. The content excludes `\n` and the
/// `\r` of a `\r\n` pair (D1).
pub fn lines(src: &str) -> impl Iterator<Item = (Span, usize)> + '_ {
    let bytes = src.as_bytes();
    let mut pos = 0usize;
    std::iter::from_fn(move || {
        if pos >= bytes.len() {
            return None;
        }
        let start = pos;
        let mut end = start;
        while end < bytes.len() && bytes.get(end) != Some(&b'\n') {
            end += 1;
        }
        let next = if end < bytes.len() { end + 1 } else { end };
        let content_end = if end > start && bytes.get(end - 1) == Some(&b'\r') && end < bytes.len() {
            end - 1
        } else {
            end
        };
        pos = next;
        Some((Span::new(start, content_end), next))
    })
}

/// Length of a UTF-8 BOM at the start of `src` (0 or 3).
pub fn bom_len(src: &str) -> usize {
    if src.starts_with('\u{feff}') {
        3
    } else {
        0
    }
}

fn is_blank(s: &str) -> bool {
    s.chars().all(|c| c == ' ' || c == '\t')
}

fn is_open_fence(line: &str) -> bool {
    let Some(rest) = line.strip_prefix("~~~") else { return false };
    let trimmed = rest.trim_start_matches([' ', '\t']);
    if trimmed.len() == rest.len() {
        return false;
    }
    let Some(word) = trimmed.get(..10) else { return false };
    word.eq_ignore_ascii_case("selfscribe") && is_blank(trimmed.get(10..).unwrap_or(""))
}

fn is_close_fence(line: &str) -> bool {
    line.strip_prefix("~~~").is_some_and(is_blank)
}

/// Finds the rules block (D2, D3).
pub fn split(src: &str) -> KernelSplit {
    let bom = bom_len(src);
    let rest = src.get(bom..).unwrap_or("");
    let mut iter = lines(rest).map(|(s, n)| (Span::new(s.start + bom, s.end + bom), n + bom));
    let mut open: Option<(Span, usize)> = None;
    for (span, next) in iter.by_ref() {
        let text = src.get(span.start..span.end).unwrap_or("");
        if is_blank(text) {
            continue;
        }
        if is_open_fence(text) {
            open = Some((span, next));
        }
        break;
    }
    let Some((open_span, after_open)) = open else {
        return KernelSplit::default();
    };
    for (span, next) in iter {
        let text = src.get(span.start..span.end).unwrap_or("");
        if is_close_fence(text) {
            return KernelSplit {
                open_fence: Some(open_span),
                close_fence: Some(span),
                rules: Some(Span::new(after_open, span.start)),
                unclosed: false,
                unclosed_fence: None,
                body_start: next,
            };
        }
    }
    KernelSplit { unclosed: true, unclosed_fence: Some(open_span), ..KernelSplit::default() }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_block_and_body() {
        let src = "\n  \n~~~   selfscribe\ninline *_* -> em\n~~~  \nbody\n";
        let s = split(src);
        assert!(s.has_block());
        assert_eq!(&src[s.rules.unwrap().start..s.rules.unwrap().end], "inline *_* -> em\n");
        assert_eq!(&src[s.body_start..], "body\n");
    }

    #[test]
    fn needs_space_and_no_indent() {
        assert!(!split("~~~selfscribe\n~~~\n").has_block());
        assert!(!split(" ~~~ selfscribe\n~~~\n").has_block());
        assert!(!split("text\n~~~ selfscribe\n~~~\n").has_block());
    }

    #[test]
    fn unclosed_is_not_a_block() {
        let s = split("~~~ selfscribe\ninline *_* -> em\n");
        assert!(!s.has_block());
        assert!(s.unclosed);
        assert_eq!(s.body_start, 0);
        assert_eq!(s.unclosed_fence, Some(Span::new(0, 14)));
    }

    #[test]
    fn crlf_and_bom() {
        let src = "\u{feff}~~~ selfscribe\r\nx\r\n~~~\r\nbody";
        let s = split(src);
        assert!(s.has_block());
        assert_eq!(s.open_fence, Some(Span::new(3, 17)));
        assert_eq!(&src[s.body_start..], "body");
    }

    #[test]
    fn lines_strip_cr() {
        let v: Vec<_> = lines("a\r\nb\n\nc\r").collect();
        assert_eq!(
            v,
            vec![(Span::new(0, 1), 3), (Span::new(3, 4), 5), (Span::new(5, 5), 6), (Span::new(6, 8), 8)]
        );
    }
}
