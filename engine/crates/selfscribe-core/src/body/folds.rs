//! Fold ranges (D51, D66.8) and `blanklines keep` breaks (D54, D66.6).

use super::text::LineRec;
use crate::ast::{Fold, FoldKind, MadeBy, Node};
use crate::span::Span;

/// The rules fold: from the end of the opening fence line to the end of the closing one.
pub(crate) fn rules_fold(src: &str, rules_span: Span) -> Option<Fold> {
    let rest = src.get(rules_span.start..rules_span.end)?;
    let nl = rest.find('\n')?;
    let mut start = rules_span.start + nl;
    if start > rules_span.start && src.as_bytes().get(start - 1) == Some(&b'\r') {
        start -= 1;
    }
    (start < rules_span.end).then_some(Fold {
        kind: FoldKind::Rules,
        level: 0,
        span: Span::new(start, rules_span.end),
    })
}

/// What a comment line of the rules block says about folding (D124).
#[derive(Clone, Copy, PartialEq, Eq)]
enum Marker {
    /// `# region NAME` (or `#region`).
    Start,
    /// `# endregion`.
    End,
    /// `# ---- NAME ----`: a section comment, as the built-in rulebooks write them.
    Section,
}

fn marker(line: &str) -> Option<Marker> {
    let rest = line.trim_start().strip_prefix('#')?.trim_start();
    let word = rest.get(..rest.find(char::is_whitespace).unwrap_or(rest.len()))?.to_ascii_lowercase();
    match word.as_str() {
        "endregion" => Some(Marker::End),
        "region" => Some(Marker::Start),
        _ if rest.starts_with("---") => Some(Marker::Section),
        _ => None,
    }
}

/// Folds inside the rules block (D124): `# region NAME` to `# endregion` (nested regions
/// allowed; one left open runs to the block's end), and each `# ----` section comment to the
/// last line before the next marker. Both are ordinary comments to the rules.
pub(crate) fn region_folds(src: &str, rules_span: Span) -> Vec<Fold> {
    let Some(text) = src.get(rules_span.start..rules_span.end) else { return Vec::new() };
    // (start, end without the line break) of each line inside the fences.
    let mut lines: Vec<(usize, usize)> = Vec::new();
    let mut at = rules_span.start;
    for raw in text.split('\n') {
        let end = at + raw.strip_suffix('\r').unwrap_or(raw).len();
        lines.push((at, end));
        at += raw.len() + 1;
    }
    // Leave out the opening fence, and the closing one when there is one.
    let body = lines.get(1..).unwrap_or(&[]);
    let body = match body.split_last() {
        Some((last, rest)) if src.get(last.0..last.1).is_some_and(|l| l.trim_start().starts_with("~~~")) => {
            rest
        }
        _ => body,
    };
    let blank =
        |k: usize| body.get(k).and_then(|&(a, b)| src.get(a..b)).map_or(true, |l| l.trim().is_empty());
    // The last non-blank line at or before `k`, not before `head`.
    let last_text = |head: usize, k: usize| {
        let mut j = k;
        while j > head && blank(j) {
            j -= 1;
        }
        j
    };
    let mut out = Vec::new();
    let mut fold = |head: usize, tail: usize, level: u8| {
        if let (true, Some(&(_, from)), Some(&(_, to))) = (tail > head, body.get(head), body.get(tail)) {
            out.push(Fold { kind: FoldKind::Region, level, span: Span::new(from, to) });
        }
    };
    let mut open: Vec<usize> = Vec::new();
    let mut section: Option<(usize, u8)> = None;
    for (k, &(a, b)) in body.iter().enumerate() {
        let Some(m) = src.get(a..b).and_then(marker) else { continue };
        if let Some((head, level)) = section.take() {
            fold(head, last_text(head, k.saturating_sub(1)), level);
        }
        match m {
            Marker::Start => open.push(k),
            Marker::End => {
                if let Some(head) = open.pop() {
                    fold(head, k, u8::try_from(open.len() + 1).unwrap_or(u8::MAX));
                }
            }
            Marker::Section => section = Some((k, u8::try_from(open.len() + 1).unwrap_or(u8::MAX))),
        }
    }
    let end = body.len().saturating_sub(1);
    if let Some((head, level)) = section {
        fold(head, last_text(head, end), level);
    }
    while let Some(head) = open.pop() {
        fold(head, last_text(head, end), u8::try_from(open.len() + 1).unwrap_or(u8::MAX));
    }
    out
}

/// Section folds from `fold N` headers: each runs to the line before the next header of
/// level <= N (or the end), trailing blank lines excluded; empty ranges are dropped.
pub(crate) fn section_folds(lines: &[LineRec], headers: &mut [(usize, u8)]) -> Vec<Fold> {
    headers.sort_by_key(|h| h.0);
    let mut out = Vec::new();
    // next_at[l]: nearest later header line with level l.
    let mut next_at: [Option<usize>; 256] = [None; 256];
    let mut ends = vec![lines.len(); headers.len()];
    for (k, &(line, level)) in headers.iter().enumerate().rev() {
        let next = next_at.iter().take(level as usize + 1).flatten().min().copied();
        if let Some(e) = ends.get_mut(k) {
            *e = next.unwrap_or(lines.len());
        }
        if let Some(slot) = next_at.get_mut(level as usize) {
            *slot = Some(line);
        }
    }
    for (&(h, level), &end) in headers.iter().zip(&ends) {
        let mut last = end.saturating_sub(1);
        while last > h && lines.get(last).is_some_and(|l| l.blank) {
            last -= 1;
        }
        if last <= h {
            continue;
        }
        if let (Some(head), Some(tail)) = (lines.get(h), lines.get(last)) {
            out.push(Fold { kind: FoldKind::Section, level, span: Span::new(head.span.end, tail.span.end) });
        }
    }
    out
}

/// Inserts a `<br>` node for each blank line lying between two top-level nodes (D54).
pub(crate) fn blank_breaks(lines: &[LineRec], nodes: Vec<Node>) -> Vec<Node> {
    let line_of = |off: usize| lines.partition_point(|l| l.span.start <= off).saturating_sub(1);
    let mut out: Vec<Node> = Vec::with_capacity(nodes.len());
    for n in nodes {
        if let Some(prev) = out.last() {
            let a = line_of(prev.span.end);
            let b = line_of(n.span.start);
            for l in lines.get(a + 1..b).unwrap_or(&[]) {
                if l.blank {
                    out.push(Node::element("br", MadeBy::Break, l.span));
                }
            }
        }
        out.push(n);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::body::text::build_lines;

    #[test]
    fn sections_stop_at_same_or_higher_level() {
        let src = "# A\ntext\n## B\nmore\n\n## C\n# D\n## E\n\n";
        let lines = build_lines(src, 0, 2);
        let mut h = vec![(0, 1), (2, 2), (5, 2), (6, 1), (7, 2)];
        let folds = section_folds(&lines, &mut h);
        let rows: Vec<(u8, usize, usize)> = folds
            .iter()
            .map(|f| {
                let a = lines.iter().position(|l| l.span.end == f.span.start).unwrap();
                let b = lines.iter().position(|l| l.span.end == f.span.end).unwrap();
                (f.level, a, b)
            })
            .collect();
        assert_eq!(rows, vec![(1, 0, 5), (2, 2, 3), (1, 6, 7)]);
    }

    #[test]
    fn rules_fold_spans_fences() {
        let src = "~~~ selfscribe\r\nx\r\n~~~\r\nbody";
        let f = rules_fold(src, Span::new(0, 22)).unwrap();
        assert_eq!(f.span, Span::new(14, 22));
    }
}
