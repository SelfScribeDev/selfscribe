//! A `signature` column's cells (D258): a signature kept as text, drawn small.
//!
//! A cell is the sketch block's own pen lines (D248) joined with `; `, ending in the date it
//! was signed: `pen 3: 12,96 40,60 61,92; pen 3: 120,80 190,78; signed 2026-11-21 14:05`.
//! Places are whole numbers in the signature box, 420 by 150; the cell is at most 2000
//! characters. The app's `signature.ts`, the form pages' pad and the hosted form's handler
//! keep to the same shape. Drawn as `penPath` and `signedOn` draw it (`sketch.ts`).

use std::fmt::Write as _;

/// The signature box, as the sketch block's signature mode (`SIGN_SIZE`).
pub const SIGN_W: u32 = 420;
pub const SIGN_H: u32 = 150;
/// The most characters a signature cell holds.
pub const SIGN_MAX: usize = 2000;

/// A signature read from its cell.
#[derive(Debug, PartialEq, Eq)]
pub struct Signature {
    pub strokes: Vec<Vec<(u32, u32)>>,
    /// As written: `2026-11-21 14:05`.
    pub signed: String,
}

/// A whole number of one to three digits.
fn small(s: &str) -> Option<u32> {
    if s.is_empty() || s.len() > 3 || !s.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    s.parse().ok()
}

/// `2026-11-21 14:05`, exactly.
fn stamp_ok(s: &str) -> bool {
    let b = s.as_bytes();
    b.len() == 16
        && b.iter().enumerate().all(|(i, c)| match i {
            4 | 7 => *c == b'-',
            10 => *c == b' ',
            13 => *c == b':',
            _ => c.is_ascii_digit(),
        })
}

/// The signature in a cell, or `None` when the cell is not one in shape and size.
pub fn parse(v: &str) -> Option<Signature> {
    if v.len() > SIGN_MAX {
        return None;
    }
    let mut parts: Vec<&str> = v.split("; ").collect();
    let signed = parts.pop()?.strip_prefix("signed ")?;
    if !stamp_ok(signed) || parts.is_empty() {
        return None;
    }
    let mut strokes = Vec::with_capacity(parts.len());
    for part in parts {
        let pts = part.strip_prefix("pen 3: ")?;
        let mut stroke = Vec::new();
        for p in pts.split(' ') {
            let (x, y) = p.split_once(',')?;
            let (x, y) = (small(x)?, small(y)?);
            if x > SIGN_W || y > SIGN_H {
                return None;
            }
            stroke.push((x, y));
        }
        strokes.push(stroke);
    }
    Some(Signature { strokes, signed: signed.to_string() })
}

/// Whether a cell is a signature.
pub fn is_signature(v: &str) -> bool {
    parse(v).is_some()
}

/// Half a whole number, as JavaScript writes it (`12`, `12.5`).
fn half(n: u32) -> String {
    if n % 2 == 0 {
        (n / 2).to_string()
    } else {
        format!("{}.5", n / 2)
    }
}

/// A stroke as a smooth path, as `penPath`: through the middles of its points.
pub fn pen_path(pts: &[(u32, u32)]) -> String {
    let mut d = String::new();
    let Some(&(x0, y0)) = pts.first() else { return d };
    let _ = write!(d, "M{x0} {y0}");
    match pts.len() {
        1 => d.push_str("l0.01 0"),
        2 => {
            if let Some(&(x, y)) = pts.get(1) {
                let _ = write!(d, "L{x} {y}");
            }
        }
        n => {
            for w in pts.get(1..n).unwrap_or(&[]).windows(2) {
                if let (Some(&(ax, ay)), Some(&(bx, by))) = (w.first(), w.get(1)) {
                    let _ = write!(d, "Q{ax} {ay} {} {}", half(ax + bx), half(ay + by));
                }
            }
            if let Some(&(x, y)) = pts.last() {
                let _ = write!(d, "L{x} {y}");
            }
        }
    }
    d
}

/// The day a signature was signed as people write it (`21 Nov 2026`), as `signedOn`.
pub fn signed_on(written: &str) -> String {
    const MONTHS: [&str; 12] =
        ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    let (Some(y), Some(m), Some(d)) = (written.get(0..4), written.get(5..7), written.get(8..10)) else {
        return written.to_string();
    };
    let month = m.parse::<usize>().ok().and_then(|m| m.checked_sub(1)).and_then(|i| MONTHS.get(i));
    match (month, d.parse::<u32>()) {
        (Some(month), Ok(day)) => format!("{day} {month} {y}"),
        _ => written.to_string(),
    }
}

/// A signature cell drawn small, with the day it was signed: the ink in the text's colour, so
/// it reads on any page and in every export.
pub fn draw(out: &mut String, sig: &Signature) {
    let on = signed_on(&sig.signed);
    let _ = write!(
        out,
        "<figure class=\"self-sig\"><svg class=\"self-sig-svg\" viewBox=\"0 0 {SIGN_W} {SIGN_H}\" width=\"112\" height=\"40\" role=\"img\" aria-label=\"Signed {on}\"><g fill=\"none\" stroke=\"currentColor\" stroke-width=\"3\" stroke-linecap=\"round\" stroke-linejoin=\"round\">"
    );
    for s in &sig.strokes {
        let _ = write!(out, "<path d=\"{}\"/>", pen_path(s));
    }
    let _ = write!(out, "</g></svg><figcaption>{on}</figcaption></figure>");
}

/// The line to sign on of a printed form: the rule and its cross, as the sketch block draws them.
pub fn blank(out: &mut String) {
    let y = SIGN_H - 34;
    let _ = write!(
        out,
        "<svg class=\"self-sig-blank\" viewBox=\"0 0 {SIGN_W} {SIGN_H}\" width=\"210\" height=\"75\" role=\"img\" aria-label=\"A line to sign on\"><g fill=\"none\" stroke=\"currentColor\" stroke-linecap=\"round\" opacity=\"0.55\"><path d=\"M24 {y}H{}\" stroke-width=\"1.2\"/><path d=\"M30 {}l12 12m0 -12l-12 12\" stroke-width=\"1.6\"/></g></svg>",
        SIGN_W - 24,
        y - 22
    );
}

#[cfg(test)]
mod tests {
    use super::*;

    const GOOD: &str = "pen 3: 12,96 40,60 61,92 88,57; pen 3: 300,61; signed 2026-11-21 14:05";

    #[test]
    fn reads_a_signature_and_draws_it_as_the_sketch_does() {
        let sig = parse(GOOD).unwrap();
        assert_eq!(sig.strokes, vec![vec![(12, 96), (40, 60), (61, 92), (88, 57)], vec![(300, 61)]]);
        assert_eq!(sig.signed, "2026-11-21 14:05");
        assert_eq!(
            pen_path(&[(12, 96), (40, 60), (61, 92), (88, 57)]),
            "M12 96Q40 60 50.5 76Q61 92 74.5 74.5L88 57"
        );
        assert_eq!(pen_path(&[(300, 61)]), "M300 61l0.01 0");
        assert_eq!(pen_path(&[(1, 2), (3, 4)]), "M1 2L3 4");
        assert_eq!(signed_on("2026-11-21 14:05"), "21 Nov 2026");
        let mut out = String::new();
        draw(&mut out, &sig);
        assert!(out.contains("aria-label=\"Signed 21 Nov 2026\""));
        assert!(out.contains("<figcaption>21 Nov 2026</figcaption>"));
        assert_eq!(out.matches("<path ").count(), 2);
    }

    #[test]
    fn refuses_what_is_not_a_signature() {
        let long = GOOD.replace("; signed", &format!("{}; signed", " 1,1".repeat(600)));
        for bad in [
            "",
            "Ana Lindqvist",
            "pen 3: 10,10 20,20",
            "signed 2026-11-21 14:05",
            "pen 3: 10,10; signed yesterday",
            "pen 3: 10,10 500,20; signed 2026-11-21 14:05",
            "pen 3: 10,10 20,160; signed 2026-11-21 14:05",
            "pen 3: 10,10  20,20; signed 2026-11-21 14:05",
            "pen 3: -1,10; signed 2026-11-21 14:05",
            "pen red 3: 10,10; signed 2026-11-21 14:05",
            "line 10,10 20,20; signed 2026-11-21 14:05",
            "pen 3: 1000,10; signed 2026-11-21 14:05",
            long.as_str(),
        ] {
            assert!(!is_signature(bad), "{bad:.60}");
        }
        assert!(is_signature(GOOD));
    }

    #[test]
    fn a_blank_line_has_the_rule_and_the_cross() {
        let mut out = String::new();
        blank(&mut out);
        assert!(out.contains("M24 116H396"));
        assert!(out.contains("M30 94l12 12m0 -12l-12 12"));
    }
}
