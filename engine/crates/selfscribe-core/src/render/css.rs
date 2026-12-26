//! CSS block renderer (D41). Track C.

use crate::ast::Document;
use crate::rules::{ClassStyle, PaletteEntry, Rule};

/// The document's CSS: the palette (D129), then the class styles (D130), then every active
/// styled rule in id order (D41):
///
/// ```text
/// /* palette */
/// :where(.self-doc, .self-palette) { --NAME: VALUE; --NAME: light-dark(VALUE, DARK) }
/// /* FILE:LINE */
/// :where(.self-doc, .self-palette) .NAME { DECL; DECL }
/// /* FILE:LINE */
/// .CLASS { DECL; DECL }
/// ```
///
/// FILE is the origin file key and LINE the origin line (D66.9). Rules that are overridden or
/// disabled, have no style class, or whose every declaration was dropped as unsafe emit
/// nothing; so do classes with no declarations. Each emitted line ends with `\n`.
pub fn render(doc: &Document) -> String {
    let mut out = String::new();
    push_palette(&mut out, &doc.table.palette);
    for class in &doc.table.classes {
        push_class(&mut out, class);
    }
    for rule in &doc.table.rules {
        push_rule(&mut out, rule);
    }
    out
}

/// The palette as custom properties. A dark value comes second, through `light-dark()`, so a
/// browser without it keeps the plain value; `light-dark()` follows the page's
/// `color-scheme`, which hosts set from their theme.
fn push_palette(out: &mut String, palette: &[PaletteEntry]) {
    if palette.is_empty() {
        return;
    }
    let mut decls: Vec<String> = Vec::new();
    for e in palette {
        decls.push(format!("--{}: {}", e.name, e.value));
        if let Some(dark) = &e.dark {
            decls.push(format!("--{}: light-dark({}, {})", e.name, e.value, dark));
        }
    }
    // `--on-NAME`: text that reads on the colour (near-black or white), for each shade, unless
    // the palette names an `on-NAME` of its own.
    for e in palette {
        if palette.iter().any(|o| o.name == format!("on-{}", e.name)) {
            continue;
        }
        let Some(light) = on_colour(&e.value) else { continue };
        match e.dark.as_deref().map(on_colour) {
            Some(Some(dark)) if dark != light => {
                decls.push(format!("--on-{}: light-dark({light}, {dark})", e.name));
            }
            Some(None) => {}
            _ => decls.push(format!("--on-{}: {light}", e.name)),
        }
    }
    out.push_str("/* palette */\n:where(.self-doc, .self-palette) { ");
    out.push_str(&decls.join("; "));
    out.push_str(" }\n");
}

/// The text colour that reads best on `value` (a hex or `rgb()` colour): near-black or white,
/// whichever has the higher contrast (WCAG). `None` for anything else.
pub(crate) fn on_colour(value: &str) -> Option<&'static str> {
    let (r, g, b) = parse_rgb(value.trim())?;
    let lin = |c: f64| {
        let c = c / 255.0;
        if c <= 0.04045 {
            c / 12.92
        } else {
            ((c + 0.055) / 1.055).powf(2.4)
        }
    };
    let l = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
    // The near-black, #16181d, has a luminance of about 0.009.
    let with_white = 1.05 / (l + 0.05);
    let with_black = (l + 0.05) / 0.059;
    Some(if with_black >= with_white { "#16181d" } else { "#ffffff" })
}

fn parse_rgb(v: &str) -> Option<(f64, f64, f64)> {
    if let Some(hex) = v.strip_prefix('#') {
        let d = |s: &str| u8::from_str_radix(s, 16).ok().map(f64::from);
        let two = |i: usize| hex.get(i..i + 2).and_then(d);
        let one = |i: usize| hex.get(i..i + 1).and_then(|c| d(&c.repeat(2)));
        return match hex.len() {
            3 | 4 => Some((one(0)?, one(1)?, one(2)?)),
            6 | 8 => Some((two(0)?, two(2)?, two(4)?)),
            _ => None,
        };
    }
    let inner = v.strip_prefix("rgb(").or_else(|| v.strip_prefix("rgba("))?.strip_suffix(')')?;
    let parts: Vec<f64> = inner
        .split(|c: char| c == ',' || c == '/' || c.is_whitespace())
        .filter(|p| !p.is_empty())
        .take(3)
        .map(|p| p.parse::<f64>().ok())
        .collect::<Option<_>>()?;
    match parts.as_slice() {
        [r, g, b] => Some((*r, *g, *b)),
        _ => None,
    }
}

fn origin_comment(out: &mut String, file: &str, line: u32) {
    out.push_str("/* ");
    // A `*/` inside a file key would end the comment early and let the rest of the key
    // through as CSS; break the pair. Keys never contain it in practice.
    out.push_str(&file.replace("*/", "* /"));
    out.push(':');
    out.push_str(&line.to_string());
    out.push_str(" */\n");
}

fn push_class(out: &mut String, class: &ClassStyle) {
    let decls: Vec<&str> = class.style.iter().map(|d| d.trim()).filter(|d| !d.is_empty()).collect();
    if decls.is_empty() {
        return;
    }
    origin_comment(out, &class.origin.file, class.origin.line);
    // Inside the document only: a host puts this CSS on its whole page, and a bare `.note`
    // would style the host's own elements too. `:where()` keeps the specificity of `.NAME`.
    let selector = format!(":where(.self-doc, .self-palette) .{}{}", class.name, class.selector);
    push_block(out, &selector, &decls);
}

fn push_block(out: &mut String, selector: &str, decls: &[&str]) {
    out.push_str(selector);
    out.push_str(" { ");
    out.push_str(&decls.join("; "));
    out.push_str(" }\n");
    // `show "…"`: the words that stand in place of those typed.
    if decls.iter().any(|d| d.starts_with("--show:")) && !selector.contains("::") {
        out.push_str(selector);
        out.push_str("::before { content: var(--show) }\n");
    }
    // `draw cover`: the pointer, a finger or the keyboard on it shows what is under.
    if decls.contains(&"--draw: cover") && !selector.contains("::") {
        out.push_str(selector);
        out.push_str(":is(:hover, :focus) { font-feature-settings: \"calt\" 0 }\n");
    }
}

fn push_rule(out: &mut String, rule: &Rule) {
    if !rule.is_active() {
        return;
    }
    let Some(class) = rule.style_class.as_deref() else { return };
    let decls: Vec<&str> = rule.style.iter().map(|d| d.trim()).filter(|d| !d.is_empty()).collect();
    if decls.is_empty() {
        return;
    }
    origin_comment(out, &rule.origin.file, rule.origin.line);
    push_block(out, &format!(".{class}"), &decls);
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::render::test_util::{doc_with_rules, rule};

    #[test]
    fn skips_inactive_unstyled_and_emptied_rules() {
        let mut a = rule(1, "line", "p", "doc.self", 2);
        a.style_class = Some("self-r1".into());
        a.style = vec!["color: red".into(), " ".into(), "font-weight: 600".into()];
        let mut b = rule(2, "line", "p", "doc.self", 3);
        b.style_class = Some("self-r2".into());
        let mut c = rule(3, "line", "p", "doc.self", 4);
        c.style_class = Some("c".into());
        c.style = vec!["color: blue".into()];
        c.overridden_by = Some(4);
        let d = rule(4, "line", "p", "a*/b", 5);
        let mut e = rule(5, "line", "p", "a*/b", 6);
        e.style_class = Some("e".into());
        e.style = vec!["x: y".into()];
        let doc = doc_with_rules(vec![a, b, c, d, e]);
        assert_eq!(
            render(&doc),
            "/* doc.self:2 */\n.self-r1 { color: red; font-weight: 600 }\n/* a* /b:6 */\n.e { x: y }\n"
        );
    }
}

#[cfg(test)]
mod on_colour_tests {
    use super::on_colour;

    #[test]
    fn text_on_a_colour_is_near_black_or_white_by_contrast() {
        assert_eq!(on_colour("#ffe066"), Some("#16181d"));
        assert_eq!(on_colour("#1c64d8"), Some("#ffffff"));
        assert_eq!(on_colour("#fff"), Some("#16181d"));
        assert_eq!(on_colour("rgb(20, 30, 40)"), Some("#ffffff"));
        assert_eq!(on_colour("#6cc8e0cc"), Some("#16181d"));
        assert_eq!(on_colour("crimson"), None);
        assert_eq!(on_colour("var(--x)"), None);
    }
}
