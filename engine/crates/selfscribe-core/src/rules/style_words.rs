//! Style words (D275): plain words in a rule's or a class's `{ }` that stand for CSS.
//!
//! `{ bold warm pill }` says what `{ font-weight: 700; color: var(--warm); border-radius: 999px }`
//! says, the way `palette` says `A dark B` instead of `light-dark(A, B)`. CSS still works:
//! a part with a `:` is a declaration, and parts are separated by `;`, so
//! `{ card warm; transform: rotate(-1deg) }` mixes the two.
//!
//! What a word becomes is fixed here and listed in spec 02 §4.1. Words never fetch and never
//! reach outside the element; the compiler still checks every declaration they give (D42).

use crate::render::css::on_colour;

/// What a `{ }` block's parts became.
#[derive(Debug, Default, PartialEq, Eq)]
pub struct Expanded {
    /// The declarations in the order they apply. The defaults a word brings (a `row`'s gap,
    /// a `card`'s padding) come first, then every word and declaration as written, so a word
    /// written later wins and so does any word written after a combination.
    pub css: Vec<String>,
    /// One sentence per word that could not be read.
    pub problems: Vec<String>,
}

/// Every style word, for suggestions and for the editor's word list.
pub const WORDS: &[&str] = &[
    // text
    "bold",
    "semibold",
    "medium",
    "heavy",
    "light",
    "regular",
    "italic",
    "upright",
    "underline",
    "strike",
    "no-underline",
    "uppercase",
    "caps",
    "no-caps",
    "lowercase",
    "capitalise",
    "capitalize",
    "small-caps",
    "serif",
    "sans",
    "mono",
    "font",
    "tiny",
    "small",
    "large",
    "big",
    "huge",
    "size",
    "spaced",
    "tight",
    "snug",
    "airy",
    "line-height",
    "left",
    "right",
    "centre",
    "center",
    "centred",
    "centered",
    "justify",
    "justified",
    "nowrap",
    "no-wrap",
    "balanced",
    "tabular",
    "muted",
    "faint",
    "opacity",
    "text",
    // colour
    "colour",
    "color",
    "on",
    "background",
    "tint",
    // space and size
    "pad",
    "padding",
    "margin",
    "above",
    "below",
    "indent",
    "first-indent",
    "hang",
    "gap",
    "width",
    "max-width",
    "min-width",
    "height",
    "min-height",
    "max-height",
    "middle",
    // lines and corners
    "border",
    "line",
    "round",
    "rounded",
    "pill",
    "circle",
    "shadow",
    // layout
    "row",
    "column",
    "stack",
    "grid",
    "columns",
    "spread",
    "pack",
    "sit",
    "align",
    "raise",
    "grow",
    "inline",
    "block",
    "hide",
    "float",
    "tilt",
    "clip",
    "scroll",
    "no-bullets",
    "bullet",
    "draw",
    "show",
    "drop",
    "keep-together",
    "new-page",
    // combinations
    "card",
    "chip",
    "label",
    "callout",
];

/// What `draw NAME` can draw. The drawing is a font's work (`packages/selfscribe-font`): the text
/// stays as typed, in a font named after the drawing that shows it as a bar, a chart, a switch.
/// Where the font is not there, the text is what one sees.
pub const DRAWINGS: &[&str] = &[
    "bar", "slider", "pie", "ring", "bars", "line", "heat", "change", "stars", "dots", "tick", "switch",
    "track", "tabs", "keys", "swatch", "cover", "tally", "beats", "chords", "knit", "dice", "clock", "hours",
    "sum", "metric", "imperial", "roman", "morse", "sort",
];

/// Drawings that are words or long: they may break over lines like any text.
const DRAWN_TEXT: &[&str] = &["change", "cover", "sum", "metric", "imperial", "roman", "morse"];

const FONT_UI: &str = "var(--doc-font-ui, system-ui, sans-serif)";
const FONT_SERIF: &str =
    "\"Source Serif 4 Variable\", \"Source Serif 4\", Charter, \"Iowan Old Style\", Georgia, serif";
const FONT_SANS: &str = "\"Inter Variable\", Inter, system-ui, \"Segoe UI\", Roboto, sans-serif";
const FONT_MONO: &str = "var(--doc-font-mono, ui-monospace, \"Cascadia Code\", Menlo, Consolas, monospace)";
const FONT_HAND: &str = "\"Segoe Print\", \"Bradley Hand\", \"Chalkboard SE\", cursive";
/// The colour of a plain `border` or `line`: the text colour, faded.
const HAIRLINE: &str = "color-mix(in srgb, currentColor 15%, transparent)";

/// Units a length may end in.
const UNITS: &[&str] = &[
    "em", "rem", "px", "%", "ch", "ex", "lh", "rlh", "vw", "vh", "vmin", "vmax", "svh", "dvh", "pt", "pc",
    "cm", "mm", "in", "fr", "cqw", "cqh", "cqi",
];

/// Functions that give a length (or any value: `var`).
const LENGTH_FNS: &[&str] = &["calc", "min", "max", "clamp", "var"];

/// Functions that give a colour.
const COLOUR_FNS: &[&str] = &[
    "rgb",
    "rgba",
    "hsl",
    "hsla",
    "hwb",
    "lab",
    "lch",
    "oklab",
    "oklch",
    "color",
    "color-mix",
    "light-dark",
    "var",
];

/// CSS's named colours (CSS Color 4), with their values, so `on crimson` can pick the text
/// colour that reads on it.
const NAMED_COLOURS: &[(&str, &str)] = &[
    ("aliceblue", "#f0f8ff"),
    ("antiquewhite", "#faebd7"),
    ("aqua", "#00ffff"),
    ("aquamarine", "#7fffd4"),
    ("azure", "#f0ffff"),
    ("beige", "#f5f5dc"),
    ("bisque", "#ffe4c4"),
    ("black", "#000000"),
    ("blanchedalmond", "#ffebcd"),
    ("blue", "#0000ff"),
    ("blueviolet", "#8a2be2"),
    ("brown", "#a52a2a"),
    ("burlywood", "#deb887"),
    ("cadetblue", "#5f9ea0"),
    ("chartreuse", "#7fff00"),
    ("chocolate", "#d2691e"),
    ("coral", "#ff7f50"),
    ("cornflowerblue", "#6495ed"),
    ("cornsilk", "#fff8dc"),
    ("crimson", "#dc143c"),
    ("cyan", "#00ffff"),
    ("darkblue", "#00008b"),
    ("darkcyan", "#008b8b"),
    ("darkgoldenrod", "#b8860b"),
    ("darkgray", "#a9a9a9"),
    ("darkgreen", "#006400"),
    ("darkgrey", "#a9a9a9"),
    ("darkkhaki", "#bdb76b"),
    ("darkmagenta", "#8b008b"),
    ("darkolivegreen", "#556b2f"),
    ("darkorange", "#ff8c00"),
    ("darkorchid", "#9932cc"),
    ("darkred", "#8b0000"),
    ("darksalmon", "#e9967a"),
    ("darkseagreen", "#8fbc8f"),
    ("darkslateblue", "#483d8b"),
    ("darkslategray", "#2f4f4f"),
    ("darkslategrey", "#2f4f4f"),
    ("darkturquoise", "#00ced1"),
    ("darkviolet", "#9400d3"),
    ("deeppink", "#ff1493"),
    ("deepskyblue", "#00bfff"),
    ("dimgray", "#696969"),
    ("dimgrey", "#696969"),
    ("dodgerblue", "#1e90ff"),
    ("firebrick", "#b22222"),
    ("floralwhite", "#fffaf0"),
    ("forestgreen", "#228b22"),
    ("fuchsia", "#ff00ff"),
    ("gainsboro", "#dcdcdc"),
    ("ghostwhite", "#f8f8ff"),
    ("gold", "#ffd700"),
    ("goldenrod", "#daa520"),
    ("gray", "#808080"),
    ("green", "#008000"),
    ("greenyellow", "#adff2f"),
    ("grey", "#808080"),
    ("honeydew", "#f0fff0"),
    ("hotpink", "#ff69b4"),
    ("indianred", "#cd5c5c"),
    ("indigo", "#4b0082"),
    ("ivory", "#fffff0"),
    ("khaki", "#f0e68c"),
    ("lavender", "#e6e6fa"),
    ("lavenderblush", "#fff0f5"),
    ("lawngreen", "#7cfc00"),
    ("lemonchiffon", "#fffacd"),
    ("lightblue", "#add8e6"),
    ("lightcoral", "#f08080"),
    ("lightcyan", "#e0ffff"),
    ("lightgoldenrodyellow", "#fafad2"),
    ("lightgray", "#d3d3d3"),
    ("lightgreen", "#90ee90"),
    ("lightgrey", "#d3d3d3"),
    ("lightpink", "#ffb6c1"),
    ("lightsalmon", "#ffa07a"),
    ("lightseagreen", "#20b2aa"),
    ("lightskyblue", "#87cefa"),
    ("lightslategray", "#778899"),
    ("lightslategrey", "#778899"),
    ("lightsteelblue", "#b0c4de"),
    ("lightyellow", "#ffffe0"),
    ("lime", "#00ff00"),
    ("limegreen", "#32cd32"),
    ("linen", "#faf0e6"),
    ("magenta", "#ff00ff"),
    ("maroon", "#800000"),
    ("mediumaquamarine", "#66cdaa"),
    ("mediumblue", "#0000cd"),
    ("mediumorchid", "#ba55d3"),
    ("mediumpurple", "#9370db"),
    ("mediumseagreen", "#3cb371"),
    ("mediumslateblue", "#7b68ee"),
    ("mediumspringgreen", "#00fa9a"),
    ("mediumturquoise", "#48d1cc"),
    ("mediumvioletred", "#c71585"),
    ("midnightblue", "#191970"),
    ("mintcream", "#f5fffa"),
    ("mistyrose", "#ffe4e1"),
    ("moccasin", "#ffe4b5"),
    ("navajowhite", "#ffdead"),
    ("navy", "#000080"),
    ("oldlace", "#fdf5e6"),
    ("olive", "#808000"),
    ("olivedrab", "#6b8e23"),
    ("orange", "#ffa500"),
    ("orangered", "#ff4500"),
    ("orchid", "#da70d6"),
    ("palegoldenrod", "#eee8aa"),
    ("palegreen", "#98fb98"),
    ("paleturquoise", "#afeeee"),
    ("palevioletred", "#db7093"),
    ("papayawhip", "#ffefd5"),
    ("peachpuff", "#ffdab9"),
    ("peru", "#cd853f"),
    ("pink", "#ffc0cb"),
    ("plum", "#dda0dd"),
    ("powderblue", "#b0e0e6"),
    ("purple", "#800080"),
    ("rebeccapurple", "#663399"),
    ("red", "#ff0000"),
    ("rosybrown", "#bc8f8f"),
    ("royalblue", "#4169e1"),
    ("saddlebrown", "#8b4513"),
    ("salmon", "#fa8072"),
    ("sandybrown", "#f4a460"),
    ("seagreen", "#2e8b57"),
    ("seashell", "#fff5ee"),
    ("sienna", "#a0522d"),
    ("silver", "#c0c0c0"),
    ("skyblue", "#87ceeb"),
    ("slateblue", "#6a5acd"),
    ("slategray", "#708090"),
    ("slategrey", "#708090"),
    ("snow", "#fffafa"),
    ("springgreen", "#00ff7f"),
    ("steelblue", "#4682b4"),
    ("tan", "#d2b48c"),
    ("teal", "#008080"),
    ("thistle", "#d8bfd8"),
    ("tomato", "#ff6347"),
    ("turquoise", "#40e0d0"),
    ("violet", "#ee82ee"),
    ("wheat", "#f5deb3"),
    ("white", "#ffffff"),
    ("whitesmoke", "#f5f5f5"),
    ("yellow", "#ffff00"),
    ("yellowgreen", "#9acd32"),
];

/// Whether `name` is one of CSS's named colours.
pub fn is_named_colour(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    NAMED_COLOURS.iter().any(|(n, _)| *n == lower)
}

/// CSS properties people write without the colon; an unknown word that is one of these gets
/// a hint about the colon rather than a guess at a word.
const CSS_PROPS: &[&str] = &[
    "font-weight",
    "font-size",
    "font-style",
    "font-family",
    "font-variant",
    "letter-spacing",
    "text-transform",
    "text-align",
    "text-decoration",
    "text-indent",
    "white-space",
    "display",
    "flex",
    "flex-wrap",
    "flex-direction",
    "justify-content",
    "align-items",
    "place-items",
    "grid-template-columns",
    "border-radius",
    "border-top",
    "border-bottom",
    "border-left",
    "border-right",
    "border-color",
    "box-shadow",
    "margin-top",
    "margin-bottom",
    "margin-left",
    "margin-right",
    "padding-top",
    "padding-bottom",
    "padding-left",
    "padding-right",
    "overflow",
    "position",
    "top",
    "bottom",
    "content",
    "list-style",
    "vertical-align",
    "cursor",
    "transform",
    "background-color",
    "outline",
];

/// Whether `part` is a CSS declaration: it has a `:` outside quotes and parentheses.
pub fn is_declaration(part: &str) -> bool {
    let mut depth = 0u32;
    let mut quote: Option<char> = None;
    for c in part.chars() {
        match quote {
            Some(q) => {
                if c == q {
                    quote = None;
                }
            }
            None => match c {
                '"' | '\'' => quote = Some(c),
                '(' => depth += 1,
                ')' => depth = depth.saturating_sub(1),
                ':' if depth == 0 => return true,
                _ => {}
            },
        }
    }
    false
}

/// Expands the parts of a `{ }` block (as split on `;`) into CSS. `palette` says whether a
/// name is in the document's palette: such a name is a colour (`var(--NAME)`), and it wins
/// over a CSS colour of the same name.
pub fn expand(parts: &[String], palette: &dyn Fn(&str) -> bool) -> Expanded {
    let mut w =
        Words { toks: Vec::new(), i: 0, soft: Vec::new(), hard: Vec::new(), problems: Vec::new(), palette };
    for part in parts {
        let part = part.trim();
        if part.is_empty() {
            continue;
        }
        if is_declaration(part) {
            w.hard.push(part.to_string());
            continue;
        }
        w.toks = tokens(part);
        w.i = 0;
        while w.i < w.toks.len() {
            w.word();
        }
    }
    let mut css = w.soft;
    css.extend(w.hard);
    Expanded { css, problems: w.problems }
}

/// Splits a part into words: on spaces and commas, keeping a quoted string or a function call
/// (`color-mix(in srgb, red 40%, blue)`) whole.
fn tokens(part: &str) -> Vec<&str> {
    let mut out = Vec::new();
    let mut start: Option<usize> = None;
    let mut depth = 0u32;
    let mut quote: Option<char> = None;
    for (i, c) in part.char_indices() {
        if let Some(q) = quote {
            if c == q {
                quote = None;
            }
            continue;
        }
        let sep = depth == 0 && (c.is_whitespace() || c == ',');
        if sep {
            if let Some(s) = start.take() {
                if let Some(t) = part.get(s..i) {
                    out.push(t);
                }
            }
            continue;
        }
        if start.is_none() {
            start = Some(i);
        }
        match c {
            '"' | '\'' => quote = Some(c),
            '(' => depth += 1,
            ')' => depth = depth.saturating_sub(1),
            _ => {}
        }
    }
    if let Some(s) = start {
        if let Some(t) = part.get(s..) {
            out.push(t);
        }
    }
    out
}

/// The byte length of the number `t` starts with (`-0.5` of `-0.5em`), if it starts with one.
fn number_len(t: &str) -> Option<usize> {
    let mut len = 0usize;
    let mut digits = false;
    let mut dot = false;
    for (i, c) in t.char_indices() {
        match c {
            '-' | '+' if i == 0 => {}
            '0'..='9' => digits = true,
            '.' if !dot => dot = true,
            _ => break,
        }
        len = i + 1;
    }
    digits.then_some(len)
}

fn is_number(t: &str) -> bool {
    number_len(t) == Some(t.len())
}

/// `name(…)` for one of `names`.
fn is_call(t: &str, names: &[&str]) -> bool {
    t.ends_with(')')
        && t.split_once('(').is_some_and(|(name, _)| names.iter().any(|n| n.eq_ignore_ascii_case(name)))
}

fn is_length(t: &str) -> bool {
    if t == "0" || is_call(t, LENGTH_FNS) {
        return true;
    }
    let lower = t.to_ascii_lowercase();
    if matches!(lower.as_str(), "auto" | "max-content" | "min-content" | "fit-content") {
        return true;
    }
    number_len(t).is_some_and(|n| t.get(n..).is_some_and(|u| UNITS.iter().any(|x| x.eq_ignore_ascii_case(u))))
}

fn is_percent(t: &str) -> bool {
    t.strip_suffix('%').is_some_and(is_number)
}

fn is_quoted(t: &str) -> bool {
    t.len() >= 2 && ((t.starts_with('"') && t.ends_with('"')) || (t.starts_with('\'') && t.ends_with('\'')))
}

fn is_hex(t: &str) -> bool {
    t.strip_prefix('#')
        .is_some_and(|h| matches!(h.len(), 3 | 4 | 6 | 8) && h.bytes().all(|b| b.is_ascii_hexdigit()))
}

/// A name a palette could have: a lower-case letter, then lower-case letters, digits and `-`.
fn is_name(t: &str) -> bool {
    let mut chars = t.chars();
    chars.next().is_some_and(|c| c.is_ascii_lowercase())
        && chars.all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

/// Edit distance with swapped neighbours counting as one edit, for "did you mean".
fn distance(a: &str, b: &str) -> usize {
    let a: Vec<char> = a.chars().collect();
    let b: Vec<char> = b.chars().collect();
    let at = |v: &Vec<Vec<usize>>, i: usize, j: usize| v.get(i).and_then(|r| r.get(j)).copied().unwrap_or(0);
    let mut d: Vec<Vec<usize>> = (0..=a.len())
        .map(|i| {
            (0..=b.len())
                .map(|j| {
                    if i == 0 {
                        j
                    } else if j == 0 {
                        i
                    } else {
                        0
                    }
                })
                .collect()
        })
        .collect();
    for i in 1..=a.len() {
        for j in 1..=b.len() {
            let (ca, cb) = (a.get(i - 1), b.get(j - 1));
            let mut best = (at(&d, i - 1, j) + 1)
                .min(at(&d, i, j - 1) + 1)
                .min(at(&d, i - 1, j - 1) + usize::from(ca != cb));
            if i > 1 && j > 1 && ca == b.get(j - 2) && a.get(i - 2) == cb {
                best = best.min(at(&d, i - 2, j - 2) + 1);
            }
            if let Some(cell) = d.get_mut(i).and_then(|r| r.get_mut(j)) {
                *cell = best;
            }
        }
    }
    at(&d, a.len(), b.len())
}

/// The closest style word to `t`, if one is close.
pub fn suggest(t: &str) -> Option<&'static str> {
    closest(t, WORDS)
}

fn closest(t: &str, words: &[&'static str]) -> Option<&'static str> {
    let lower = t.to_ascii_lowercase();
    let limit = if lower.chars().count() <= 3 { 1 } else { 2 };
    words
        .iter()
        .map(|w| (distance(&lower, w), *w))
        .filter(|(d, _)| *d <= limit)
        .min_by_key(|(d, _)| *d)
        .map(|(_, w)| w)
}

/// A colour as CSS, and the text colour that reads on it, when that is known.
struct Colour {
    css: String,
    on: Option<String>,
}

struct Words<'a, 'p> {
    toks: Vec<&'a str>,
    i: usize,
    /// Defaults a word brings, emitted first so anything written wins over them.
    soft: Vec<String>,
    hard: Vec<String>,
    problems: Vec<String>,
    palette: &'p dyn Fn(&str) -> bool,
}

impl<'a> Words<'a, '_> {
    fn peek(&self) -> Option<&'a str> {
        self.toks.get(self.i).copied()
    }

    fn peek_lower(&self) -> Option<String> {
        self.peek().map(str::to_ascii_lowercase)
    }

    fn hard(&mut self, decl: impl Into<String>) {
        self.hard.push(decl.into());
    }

    fn soft(&mut self, decl: impl Into<String>) {
        self.soft.push(decl.into());
    }

    fn problem(&mut self, msg: impl Into<String>) {
        self.problems.push(msg.into());
    }

    /// Up to `max` lengths, joined with spaces.
    fn lengths(&mut self, max: usize) -> Option<String> {
        let mut got = Vec::new();
        while got.len() < max {
            match self.peek() {
                Some(t) if is_length(t) => {
                    got.push(t.to_string());
                    self.i += 1;
                }
                _ => break,
            }
        }
        (!got.is_empty()).then(|| got.join(" "))
    }

    fn number(&mut self) -> Option<String> {
        let t = self.peek().filter(|t| is_number(t) || is_call(t, LENGTH_FNS))?.to_string();
        self.i += 1;
        Some(t)
    }

    /// One colour word, without what may follow it.
    fn colour_token(&self, t: &str) -> Option<Colour> {
        let lower = t.to_ascii_lowercase();
        if is_hex(t) || is_call(t, &["rgb", "rgba"]) {
            return Some(Colour { css: t.to_string(), on: on_colour(t).map(str::to_string) });
        }
        if is_call(t, COLOUR_FNS) {
            return Some(Colour { css: t.to_string(), on: None });
        }
        if matches!(lower.as_str(), "currentcolor" | "transparent" | "inherit") {
            return Some(Colour { css: t.to_string(), on: None });
        }
        if is_name(t) && (self.palette)(t) {
            return Some(Colour { css: format!("var(--{t})"), on: Some(format!("var(--on-{t})")) });
        }
        if is_name(t) && (t.starts_with("doc-") || t.starts_with("on-")) && t.len() > 4 {
            return Some(Colour { css: format!("var(--{t})"), on: None });
        }
        // `ink` is the text colour, unless the palette names its own (`ink 20%`, a faint line).
        if lower == "ink" {
            return Some(Colour { css: "currentColor".to_string(), on: None });
        }
        if let Some((_, hex)) = NAMED_COLOURS.iter().find(|(n, _)| *n == lower) {
            return Some(Colour { on: on_colour(hex).map(str::to_string), css: lower });
        }
        None
    }

    /// `COLOUR [N%] [dark COLOUR [N%]]`: a percentage fades the colour to that much,
    /// `dark` gives the colour on dark pages. `fade` is false where a percentage means
    /// something else (`tint warm 12%`).
    fn colour(&mut self, fade: bool) -> Option<Colour> {
        let light = self.one_colour(fade)?;
        if self.peek_lower().as_deref() == Some("dark") {
            let save = self.i;
            self.i += 1;
            match self.one_colour(fade) {
                Some(dark) => {
                    let on = match (light.on, dark.on) {
                        (Some(a), Some(b)) if a == b => Some(a),
                        (Some(a), Some(b)) if a.starts_with('#') && b.starts_with('#') => {
                            Some(format!("light-dark({a}, {b})"))
                        }
                        _ => None,
                    };
                    return Some(Colour { css: format!("light-dark({}, {})", light.css, dark.css), on });
                }
                None => self.i = save,
            }
        }
        Some(light)
    }

    fn one_colour(&mut self, fade: bool) -> Option<Colour> {
        let t = self.peek()?;
        let c = self.colour_token(t)?;
        self.i += 1;
        if fade {
            if let Some(p) = self.peek().filter(|p| is_percent(p)).map(str::to_string) {
                self.i += 1;
                return Some(Colour {
                    css: format!("color-mix(in srgb, {} {p}, transparent)", c.css),
                    on: None,
                });
            }
        }
        Some(c)
    }

    /// A background: a colour, or colours joined by `to` for a gradient, with `down` or
    /// `diagonal` for its direction (across is the default).
    fn paint(&mut self) -> Option<(String, Option<String>)> {
        let first = self.colour(true)?;
        let mut stops = vec![first.css.clone()];
        while self.peek_lower().as_deref() == Some("to") {
            let save = self.i;
            self.i += 1;
            if let Some(c) = self.colour(true) {
                stops.push(c.css);
            } else {
                self.i = save;
                break;
            }
        }
        if stops.len() == 1 {
            return Some((first.css, first.on));
        }
        let dir = match self.peek_lower().as_deref() {
            Some("down") => Some("180deg"),
            Some("across") => Some("90deg"),
            Some("diagonal") => Some("135deg"),
            _ => None,
        };
        if dir.is_some() {
            self.i += 1;
        }
        Some((format!("linear-gradient({}, {})", dir.unwrap_or("90deg"), stops.join(", ")), None))
    }

    /// A line: `[WIDTH] [solid|dashed|dotted|double] [COLOUR]` in any order, each optional.
    fn line_spec(&mut self) -> String {
        let (mut width, mut style, mut colour) = (None, None, None);
        for _ in 0..3 {
            let Some(t) = self.peek() else { break };
            let lower = t.to_ascii_lowercase();
            // A `var()` is a palette colour here (`border var(--kind) 30%`), unless a colour
            // came already.
            let var_colour = colour.is_none() && is_call(t, &["var"]);
            if width.is_none() && is_length(t) && !var_colour {
                width = Some(t.to_string());
                self.i += 1;
            } else if style.is_none() && matches!(lower.as_str(), "solid" | "dashed" | "dotted" | "double") {
                style = Some(lower);
                self.i += 1;
            } else if colour.is_none() {
                match self.colour(true) {
                    Some(c) => colour = Some(c.css),
                    None => break,
                }
            } else {
                break;
            }
        }
        format!(
            "{} {} {}",
            width.as_deref().unwrap_or("1px"),
            style.as_deref().unwrap_or("solid"),
            colour.as_deref().unwrap_or(HAIRLINE)
        )
    }

    fn need(&mut self, word: &str, what: &str, example: &str) {
        self.problem(format!("'{word}' needs {what}, as in '{word} {example}'"));
    }

    /// Reads one word and what it takes.
    #[allow(clippy::too_many_lines)]
    fn word(&mut self) {
        let Some(t) = self.peek() else { return };
        self.i += 1;
        let w = t.to_ascii_lowercase();
        match w.as_str() {
            // ---- text
            "bold" => self.hard("font-weight: 700"),
            "semibold" => self.hard("font-weight: 600"),
            "medium" => self.hard("font-weight: 500"),
            "heavy" => self.hard("font-weight: 800"),
            "light" => self.hard("font-weight: 300"),
            "regular" => self.hard("font-weight: 400"),
            "italic" => self.hard("font-style: italic"),
            "upright" => self.hard("font-style: normal"),
            "underline" => self.hard("text-decoration: underline"),
            "strike" => self.hard("text-decoration: line-through"),
            "no-underline" => self.hard("text-decoration: none"),
            "uppercase" | "caps" => self.hard("text-transform: uppercase"),
            "no-caps" => self.hard("text-transform: none"),
            "lowercase" => self.hard("text-transform: lowercase"),
            "capitalise" | "capitalize" => self.hard("text-transform: capitalize"),
            "small-caps" => self.hard("font-variant: small-caps"),
            "serif" => self.hard(format!("font-family: {FONT_SERIF}")),
            "sans" => self.hard(format!("font-family: {FONT_SANS}")),
            "mono" => self.hard(format!("font-family: {FONT_MONO}")),
            "font" => self.font(),
            "tiny" => self.hard("font-size: 0.75em"),
            "small" => self.hard("font-size: 0.85em"),
            "large" => self.hard("font-size: 1.15em"),
            "big" => self.hard("font-size: 1.4em"),
            "huge" => self.hard("font-size: 2em"),
            "size" => match self.lengths(1) {
                Some(l) => self.hard(format!("font-size: {l}")),
                None => self.need("size", "a size", "1.2em"),
            },
            "spaced" => {
                let l = self.lengths(1).unwrap_or_else(|| "0.08em".into());
                self.hard(format!("letter-spacing: {l}"));
            }
            "tight" => self.hard("letter-spacing: -0.02em"),
            "snug" => self.hard("line-height: 1.2"),
            "airy" => self.hard("line-height: 1.75"),
            "line-height" => match self.number().or_else(|| self.lengths(1)) {
                Some(n) => self.hard(format!("line-height: {n}")),
                None => self.need("line-height", "a number", "1.5"),
            },
            "left" => self.hard("text-align: left"),
            "right" => self.hard("text-align: right"),
            "centre" | "center" | "centred" | "centered" => self.hard("text-align: center"),
            "justify" | "justified" => self.hard("text-align: justify"),
            "nowrap" | "no-wrap" => self.hard("white-space: nowrap"),
            "balanced" => self.hard("text-wrap: balance"),
            "tabular" => self.hard("font-variant-numeric: tabular-nums"),
            "muted" => self.hard("opacity: 0.7"),
            "faint" => self.hard("opacity: 0.5"),
            "opacity" => match self.number() {
                Some(n) => self.hard(format!("opacity: {n}")),
                None => self.need("opacity", "a number from 0 to 1", "0.6"),
            },
            "text" => self.content(),
            // ---- colour
            "colour" | "color" => match self.colour(true) {
                Some(c) => self.hard(format!("color: {}", c.css)),
                None => self.need(&w, "a colour", "crimson"),
            },
            "on" => match self.paint() {
                Some((bg, on)) => {
                    self.hard(format!("background: {bg}"));
                    if let Some(on) = on {
                        self.soft(format!("color: {on}"));
                    }
                }
                None => self.need("on", "a colour", "accent"),
            },
            "background" => match self.paint() {
                Some((bg, _)) => self.hard(format!("background: {bg}")),
                None => self.need("background", "a colour", "#fff7d6"),
            },
            "tint" => {
                let c = self.colour(false);
                let pct = self.peek().filter(|p| is_percent(p)).map(str::to_string);
                if pct.is_some() {
                    self.i += 1;
                }
                let (css, default) = match c {
                    Some(c) => (c.css, "12%"),
                    None => ("currentColor".to_string(), "7%"),
                };
                let pct = pct.unwrap_or_else(|| default.to_string());
                self.hard(format!("background: color-mix(in srgb, {css} {pct}, transparent)"));
            }
            // ---- space and size
            "pad" | "padding" => {
                // `pad left 2em`: one side only.
                if let Some(side) = self.side() {
                    match self.lengths(1) {
                        Some(l) => self.hard(format!("padding-{side}: {l}")),
                        None => self.need("pad", "a size after the side", "left 1em"),
                    }
                    return;
                }
                let l = self.lengths(4).unwrap_or_else(|| "0.5em 0.8em".into());
                self.hard(format!("padding: {l}"));
            }
            "margin" => {
                if let Some(side) = self.side() {
                    match self.lengths(1) {
                        Some(l) => self.hard(format!("margin-{side}: {l}")),
                        None => self.need("margin", "a size after the side", "right 0.4em"),
                    }
                    return;
                }
                match self.lengths(4) {
                    Some(l) => self.hard(format!("margin: {l}")),
                    None => self.need("margin", "a size", "1em 0"),
                }
            }
            "above" | "below" => match self.lengths(1) {
                Some(l) => self.hard(format!("margin-{}: {l}", if w == "above" { "top" } else { "bottom" })),
                None => self.need(&w, "a size", "1em"),
            },
            "indent" => {
                let l = self.lengths(1).unwrap_or_else(|| "1.5em".into());
                self.hard(format!("margin-left: {l}"));
            }
            "hang" => {
                let l = self.lengths(1).unwrap_or_else(|| "1.5em".into());
                self.hard(format!("padding-left: {l}"));
                self.hard(format!("text-indent: -{}", l.trim_start_matches('-')));
            }
            "first-indent" => {
                let l = self.lengths(1).unwrap_or_else(|| "1.5em".into());
                self.hard(format!("text-indent: {l}"));
            }
            "gap" => match self.lengths(2) {
                Some(l) => self.hard(format!("gap: {l}")),
                None => self.need("gap", "a size", "1em"),
            },
            "width" | "max-width" | "min-width" | "height" | "min-height" | "max-height" => {
                match self.lengths(1) {
                    Some(l) => self.hard(format!("{w}: {l}")),
                    None => self.need(&w, "a size", "20em"),
                }
            }
            "middle" => {
                self.hard("margin-left: auto");
                self.hard("margin-right: auto");
            }
            // ---- lines and corners
            "border" => {
                if self.peek_lower().as_deref() == Some("none") {
                    self.i += 1;
                    self.hard("border: none");
                } else {
                    let spec = self.line_spec();
                    self.hard(format!("border: {spec}"));
                }
            }
            "line" => self.line(),
            "round" | "rounded" => {
                let l = self.lengths(4).unwrap_or_else(|| "0.4em".into());
                self.hard(format!("border-radius: {l}"));
            }
            "pill" => self.hard("border-radius: 999px"),
            "circle" => self.hard("border-radius: 50%"),
            "shadow" => match self.colour(false) {
                Some(c) => self.hard(format!(
                    "box-shadow: 0 14px 34px -18px color-mix(in srgb, {} 60%, transparent)",
                    c.css
                )),
                None => {
                    self.hard("box-shadow: 0 1px 2px rgb(0 0 0 / 0.08), 0 8px 24px -12px rgb(0 0 0 / 0.3)");
                }
            },
            // ---- layout
            "row" => {
                self.hard("display: flex");
                // `row nowrap`: one line, however long (a tick beside a long text).
                if matches!(self.peek_lower().as_deref(), Some("nowrap" | "no-wrap")) {
                    self.i += 1;
                    self.hard("flex-wrap: nowrap");
                }
                self.soft("flex-wrap: wrap");
                self.soft("align-items: center");
                self.soft("gap: 0.5em");
            }
            "column" | "stack" => {
                self.hard("display: flex");
                self.hard("flex-direction: column");
                self.soft("gap: 0.4em");
            }
            "grid" => self.grid(),
            "columns" => match self.number() {
                Some(n) => {
                    self.hard(format!("columns: {n}"));
                    self.soft("column-gap: 2em");
                }
                None => self.need("columns", "how many", "2"),
            },
            "spread" => self.hard("justify-content: space-between"),
            "pack" => self.pack(),
            "sit" => self.sit(),
            "raise" => {
                let l = self.lengths(1).unwrap_or_else(|| "0.15em".into());
                self.hard(format!("vertical-align: {l}"));
            }
            "align" => self.align(),
            "grow" => {
                let n = self.number().unwrap_or_else(|| "1".into());
                self.hard(format!("flex-grow: {n}"));
            }
            "inline" => self.hard("display: inline-block"),
            "block" => self.hard("display: block"),
            "hide" => self.hard("display: none"),
            "float" => match self.peek_lower().as_deref() {
                Some(side @ ("left" | "right")) => {
                    let side = side.to_string();
                    self.i += 1;
                    self.hard(format!("float: {side}"));
                }
                _ => self.need("float", "a side", "right"),
            },
            "tilt" => {
                match self.peek().filter(|t| is_number(t) || t.strip_suffix("deg").is_some_and(is_number)) {
                    Some(a) => {
                        let a = a.trim_end_matches("deg").to_string();
                        self.i += 1;
                        self.hard(format!("transform: rotate({a}deg)"));
                    }
                    None => self.need("tilt", "an angle in degrees", "-2"),
                }
            }
            "draw" => match self.peek_lower().filter(|n| DRAWINGS.contains(&n.as_str())) {
                Some(name) => {
                    self.i += 1;
                    self.hard(format!("--draw: {name}"));
                    self.hard(format!(
                        "font-family: var(--draw-{name}, \"Selfscribe {name}\"), var(--doc-font, system-ui), sans-serif"
                    ));
                    // Both keep the font at work where a host spaces letters or stops them joining.
                    self.hard("letter-spacing: 0");
                    self.hard("font-feature-settings: \"calt\"");
                    if !DRAWN_TEXT.contains(&name.as_str()) {
                        self.hard("white-space: nowrap");
                    }
                }
                None => match self.peek().filter(|t| !WORDS.contains(&t.to_ascii_lowercase().as_str())) {
                    Some(t) => {
                        self.i += 1;
                        let known = match closest(t, DRAWINGS) {
                            Some(s) => format!("did you mean '{s}'?"),
                            None => format!("there are {}", DRAWINGS.join(", ")),
                        };
                        self.problem(format!("unknown drawing '{t}'; {known}"));
                    }
                    None => self.need("draw", "what to draw", "bar"),
                },
            },
            // Other words in place of those typed. They stand in `::before` (render/css.rs); the
            // ones typed keep no room, and are what is copied and searched.
            "show" => match self.peek().filter(|t| is_quoted(t)).map(ToString::to_string) {
                Some(text) => {
                    self.i += 1;
                    self.hard(format!("--show: {text}"));
                    for d in [
                        "display: inline-grid",
                        "grid-template-columns: max-content 0",
                        "white-space: nowrap",
                        "overflow: clip",
                    ] {
                        self.hard(d);
                    }
                }
                None => self.need("show", "what to show instead, in quotes", "\"as soon as possible\""),
            },
            // When it goes as a reader shortens the page (`selfscribe/length`): 1 first, 5 last.
            "drop" => match self.peek_lower().filter(|t| t == "never" || is_number(t)) {
                Some(step) => {
                    self.i += 1;
                    if matches!(step.as_str(), "1" | "2" | "3" | "4" | "5" | "never") {
                        self.hard(format!("--drop: {step}"));
                    } else {
                        self.problem(format!(
                            "'drop' goes from 1 (first) to 5 (last), or 'never', not '{step}'"
                        ));
                    }
                }
                None => self.need("drop", "a step from 1 to 5, or 'never'", "2"),
            },
            "clip" => self.hard("overflow: hidden"),
            "scroll" => self.hard("overflow: auto"),
            "no-bullets" => {
                self.hard("list-style: none");
                self.hard("padding-left: 0");
            }
            "bullet" => match self.peek() {
                Some(b) if is_quoted(b) || is_name(b) => {
                    let b = b.to_string();
                    self.i += 1;
                    self.hard(format!("list-style-type: {b}"));
                }
                _ => self.need("bullet", "a mark in quotes", "\"→ \""),
            },
            "keep-together" => self.hard("break-inside: avoid"),
            "new-page" => self.hard("break-before: page"),
            // ---- combinations: their parts are defaults, so later words change them
            "card" => {
                let c = self.colour(false).map_or_else(|| "currentColor".to_string(), |c| c.css);
                self.soft("padding: 1em 1.2em");
                self.soft("border-radius: 0.6em");
                self.soft(format!("border: 1px solid color-mix(in srgb, {c} 18%, transparent)"));
                self.soft(format!("background: color-mix(in srgb, {c} 4%, transparent)"));
            }
            "chip" => {
                let c = self.colour(false);
                self.soft("display: inline-block");
                self.soft("padding: 0.1em 0.6em");
                self.soft("border-radius: 999px");
                self.soft("font-size: 0.85em");
                let mix = c.as_ref().map_or("currentColor", |c| c.css.as_str());
                self.soft(format!("background: color-mix(in srgb, {mix} 13%, transparent)"));
                if let Some(c) = c {
                    self.soft(format!("color: {}", c.css));
                }
            }
            "label" => {
                let c = self.colour(true);
                self.soft(format!("font: 700 0.75em/1.3 {FONT_UI}"));
                self.soft("letter-spacing: 0.12em");
                self.soft("text-transform: uppercase");
                if let Some(c) = c {
                    self.soft(format!("color: {}", c.css));
                }
            }
            "callout" => {
                let c = self.colour(false).map_or_else(|| "currentColor".to_string(), |c| c.css);
                self.soft("padding: 0.7em 1em");
                self.soft(format!("border-left: 4px solid {c}"));
                self.soft("border-radius: 0.3em");
                self.soft(format!("background: color-mix(in srgb, {c} 8%, transparent)"));
            }
            _ => {
                // A colour on its own is the text colour: `{ bold crimson }`.
                self.i -= 1;
                if let Some(c) = self.colour(true) {
                    self.hard(format!("color: {}", c.css));
                    return;
                }
                self.i += 1;
                self.unknown(t);
            }
        }
    }

    fn unknown(&mut self, t: &str) {
        let lower = t.to_ascii_lowercase();
        if CSS_PROPS.contains(&lower.as_str()) {
            // Its value goes with it, up to the next word.
            let mut value = Vec::new();
            while let Some(v) = self.peek() {
                if WORDS.contains(&v.to_ascii_lowercase().as_str()) {
                    break;
                }
                value.push(v);
                self.i += 1;
            }
            let value = if value.is_empty() { "…".to_string() } else { value.join(" ") };
            self.problem(format!("'{t}' is CSS: write it with a colon, '{lower}: {value}'"));
            return;
        }
        match suggest(t) {
            Some(s) => self.problem(format!("unknown style word '{t}'; did you mean '{s}'?")),
            None if is_name(t) => {
                self.problem(format!("unknown style word '{t}', and no colour of that name in the palette"));
            }
            None => self.problem(format!("unknown style word '{t}'")),
        }
    }

    /// A stock face word (`serif`, `sans`, `mono`, `hand`) as a family list.
    fn stock_face(word: &str) -> Option<&'static str> {
        match word {
            "serif" => Some(FONT_SERIF),
            "sans" => Some(FONT_SANS),
            "mono" => Some(FONT_MONO),
            "hand" => Some(FONT_HAND),
            _ => None,
        }
    }

    /// `font ui|heading|body|serif|sans|mono|hand` or quoted family names. `body` and
    /// `heading` are the page's faces (`set font`); a stock face after them is what a host
    /// without them shows (`font body mono`, a script in a typewriter face).
    fn font(&mut self) {
        let word = self.peek_lower();
        if let Some(page @ ("body" | "heading" | "headings")) = word.as_deref() {
            self.i += 1;
            let fallback = match self.peek_lower().as_deref().and_then(Self::stock_face) {
                Some(f) => {
                    self.i += 1;
                    f.to_string()
                }
                None if page == "body" => "serif".to_string(),
                None => "var(--doc-font, serif)".to_string(),
            };
            let var = if page == "body" { "--doc-font" } else { "--doc-font-heading" };
            self.hard(format!("font-family: var({var}, {fallback})"));
            return;
        }
        let face = match word.as_deref() {
            Some("ui") => Some(FONT_UI),
            Some(w) => Self::stock_face(w),
            None => None,
        };
        if let Some(face) = face {
            self.i += 1;
            self.hard(format!("font-family: {face}"));
            return;
        }
        let mut names = Vec::new();
        while let Some(t) = self.peek() {
            let generic = matches!(
                t.to_ascii_lowercase().as_str(),
                "serif" | "sans-serif" | "monospace" | "cursive" | "system-ui"
            );
            if !is_quoted(t) && !generic {
                break;
            }
            names.push(t.to_string());
            self.i += 1;
        }
        if names.is_empty() {
            self.need("font", "a face", "ui");
        } else {
            self.hard(format!("font-family: {}", names.join(", ")));
        }
    }

    /// `text "…"`: what a `::before` or `::after` shows; quoted text and `counter(…)`.
    fn content(&mut self) {
        let mut parts = Vec::new();
        while let Some(t) = self.peek() {
            if !is_quoted(t) && !is_call(t, &["counter", "counters", "attr", "var"]) {
                break;
            }
            parts.push(t.to_string());
            self.i += 1;
        }
        if parts.is_empty() {
            self.need("text", "what to show, in quotes", "\"›\"");
        } else {
            self.hard(format!("content: {}", parts.join(" ")));
        }
    }

    /// `line above|below|left|right|around … [WIDTH] [STYLE] [COLOUR]`.
    fn line(&mut self) {
        let mut sides = Vec::new();
        while let Some(s) = self.peek_lower() {
            let side = match s.as_str() {
                "above" | "top" => "border-top",
                "below" | "bottom" | "under" => "border-bottom",
                "left" => "border-left",
                "right" => "border-right",
                "around" => "border",
                _ => break,
            };
            sides.push(side);
            self.i += 1;
        }
        if sides.is_empty() {
            self.need("line", "a side", "below");
            return;
        }
        let spec = self.line_spec();
        for side in sides {
            self.hard(format!("{side}: {spec}"));
        }
    }

    /// `grid` (as many 14em columns as fit, stretched), `grid fit 12em` (as many of that
    /// width), `grid 3` (three equal columns), or `grid 4.2em 1fr` (the column widths).
    fn grid(&mut self) {
        self.hard("display: grid");
        self.soft("gap: 1em");
        let cols = match self.peek() {
            Some(n) if is_number(n) && !n.contains(['.', '-', '+']) => {
                let n = n.to_string();
                self.i += 1;
                format!("repeat({n}, minmax(0, 1fr))")
            }
            Some(f) if f.eq_ignore_ascii_case("fit") => {
                self.i += 1;
                let l = self.lengths(1).unwrap_or_else(|| "14em".into());
                format!("repeat(auto-fit, minmax(min({l}, 100%), 1fr))")
            }
            _ => match self.lengths(12) {
                Some(l) => l,
                None => "repeat(auto-fit, minmax(min(14em, 100%), 1fr))".to_string(),
            },
        };
        self.hard(format!("grid-template-columns: {cols}"));
    }

    /// A side after `pad` or `margin` (`left`, `right`, `above`, `below`), as the CSS name's end.
    fn side(&mut self) -> Option<&'static str> {
        let side = match self.peek_lower().as_deref() {
            Some("left") => "left",
            Some("right") => "right",
            Some("above" | "top") => "top",
            Some("below" | "bottom") => "bottom",
            _ => return None,
        };
        self.i += 1;
        Some(side)
    }

    /// `pack left|middle|right|spread`: where the things in a row go along it.
    fn pack(&mut self) {
        let v = match self.peek_lower().as_deref() {
            Some("left" | "start") => "flex-start",
            Some("middle" | "centre" | "center") => "center",
            Some("right" | "end") => "flex-end",
            Some("spread") => "space-between",
            _ => {
                self.need("pack", "left, middle, right or spread", "middle");
                return;
            }
        };
        self.i += 1;
        self.hard(format!("justify-content: {v}"));
    }

    /// `sit left|middle|right|top|bottom|stretch`: where this one thing sits in the column or
    /// row around it (a chat bubble to the right).
    fn sit(&mut self) {
        let v = match self.peek_lower().as_deref() {
            Some("left" | "top" | "start") => "start",
            Some("middle" | "centre" | "center") => "center",
            Some("right" | "bottom" | "end") => "end",
            Some("stretch") => "stretch",
            _ => {
                self.need("sit", "left, middle, right or stretch", "right");
                return;
            }
        };
        self.i += 1;
        self.hard(format!("align-self: {v}"));
    }

    /// `align top|middle|bottom|baseline|stretch`: how items in a row or grid line up.
    fn align(&mut self) {
        let v = match self.peek_lower().as_deref() {
            Some("top" | "start") => "start",
            Some("middle" | "centre" | "center") => "center",
            Some("bottom" | "end") => "end",
            Some("baseline") => "baseline",
            Some("stretch") => "stretch",
            _ => {
                self.need("align", "top, middle, bottom, baseline or stretch", "middle");
                return;
            }
        };
        self.i += 1;
        self.hard(format!("align-items: {v}"));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn css(text: &str) -> Vec<String> {
        css_with(text, &[])
    }

    fn css_with(text: &str, palette: &[&str]) -> Vec<String> {
        let parts = crate::safety::split_css_decls(text);
        let has = |n: &str| palette.contains(&n);
        let e = expand(&parts, &has);
        assert!(e.problems.is_empty(), "{text}: {:?}", e.problems);
        e.css
    }

    fn problems(text: &str) -> Vec<String> {
        expand(&crate::safety::split_css_decls(text), &|_| false).problems
    }

    #[test]
    fn words_and_declarations_mix() {
        assert_eq!(css("bold italic"), ["font-weight: 700", "font-style: italic"]);
        assert_eq!(css("bold; color: red"), ["font-weight: 700", "color: red"]);
        assert_eq!(css("color: red; bold, small"), ["color: red", "font-weight: 700", "font-size: 0.85em"]);
        assert_eq!(css("text \"a: b\""), ["content: \"a: b\""]);
        assert!(is_declaration("--kind: x"));
        assert!(!is_declaration("colour color-mix(in srgb, red 50%, blue)"));
    }

    #[test]
    fn colours() {
        assert_eq!(css("crimson"), ["color: crimson"]);
        assert_eq!(css_with("warm", &["warm"]), ["color: var(--warm)"]);
        // The palette wins over a CSS colour of the same name.
        assert_eq!(css_with("gold", &["gold"]), ["color: var(--gold)"]);
        assert_eq!(css("gold"), ["color: gold"]);
        assert_eq!(css("#333 dark #eee"), ["color: light-dark(#333, #eee)"]);
        assert_eq!(
            css_with("colour warm 60%", &["warm"]),
            ["color: color-mix(in srgb, var(--warm) 60%, transparent)"]
        );
        assert_eq!(css("colour doc-muted"), ["color: var(--doc-muted)"]);
        assert_eq!(
            css("line below ink 30%"),
            ["border-bottom: 1px solid color-mix(in srgb, currentColor 30%, transparent)"]
        );
        assert_eq!(css_with("ink", &["ink"]), ["color: var(--ink)"]);
        assert_eq!(
            css("grid max-content 1fr min-height 1.5em"),
            ["gap: 1em", "display: grid", "grid-template-columns: max-content 1fr", "min-height: 1.5em"]
        );
        assert_eq!(css_with("on warm", &["warm"]), ["color: var(--on-warm)", "background: var(--warm)"]);
        // A colour written beside `on` wins over the one `on` picks.
        assert_eq!(
            css_with("white on warm", &["warm"]),
            ["color: var(--on-warm)", "color: white", "background: var(--warm)"]
        );
        assert_eq!(css("on #fde68a"), ["color: #16181d", "background: #fde68a"]);
        assert_eq!(css("on crimson"), ["color: #ffffff", "background: crimson"]);
        assert_eq!(css("on gold"), ["color: #16181d", "background: gold"]);
        assert_eq!(
            css_with("on warm to honey down", &["warm", "honey"]),
            ["background: linear-gradient(180deg, var(--warm), var(--honey))"]
        );
        assert_eq!(css("tint"), ["background: color-mix(in srgb, currentColor 7%, transparent)"]);
        assert_eq!(
            css_with("tint warm 11%", &["warm"]),
            ["background: color-mix(in srgb, var(--warm) 11%, transparent)"]
        );
    }

    #[test]
    fn space_lines_and_layout() {
        assert_eq!(css("pad"), ["padding: 0.5em 0.8em"]);
        assert_eq!(css("pad 0.2em 0.6em bold"), ["padding: 0.2em 0.6em", "font-weight: 700"]);
        assert_eq!(css("margin -0.3em 0 0.9em"), ["margin: -0.3em 0 0.9em"]);
        assert_eq!(css("above 1em below 0.4em"), ["margin-top: 1em", "margin-bottom: 0.4em"]);
        assert_eq!(css("border"), ["border: 1px solid color-mix(in srgb, currentColor 15%, transparent)"]);
        assert_eq!(css_with("line left 4px warm", &["warm"]), ["border-left: 4px solid var(--warm)"]);
        assert_eq!(
            css("line above below dashed"),
            [
                "border-top: 1px dashed color-mix(in srgb, currentColor 15%, transparent)",
                "border-bottom: 1px dashed color-mix(in srgb, currentColor 15%, transparent)"
            ]
        );
        assert_eq!(
            css("row gap 1em"),
            ["flex-wrap: wrap", "align-items: center", "gap: 0.5em", "display: flex", "gap: 1em"]
        );
        assert_eq!(
            css("grid 3"),
            ["gap: 1em", "display: grid", "grid-template-columns: repeat(3, minmax(0, 1fr))"]
        );
        assert_eq!(css("grid 4.2em 1fr"), ["gap: 1em", "display: grid", "grid-template-columns: 4.2em 1fr"]);
        assert_eq!(css("round 8px"), ["border-radius: 8px"]);
        assert_eq!(
            css("row nowrap"),
            ["flex-wrap: wrap", "align-items: center", "gap: 0.5em", "display: flex", "flex-wrap: nowrap"]
        );
        assert_eq!(css("margin right 0.4em pad left 2em"), ["margin-right: 0.4em", "padding-left: 2em"]);
        assert_eq!(css("hang 1.2em"), ["padding-left: 1.2em", "text-indent: -1.2em"]);
        assert_eq!(css("font body"), ["font-family: var(--doc-font, serif)"]);
        assert_eq!(css("font body hand"), [format!("font-family: var(--doc-font, {FONT_HAND})")]);
        assert_eq!(css("tilt -1.5 no-caps"), ["transform: rotate(-1.5deg)", "text-transform: none"]);
        assert_eq!(
            css("grid fit 12em"),
            [
                "gap: 1em",
                "display: grid",
                "grid-template-columns: repeat(auto-fit, minmax(min(12em, 100%), 1fr))"
            ]
        );
        assert_eq!(
            css("pack middle raise -0.1em medium"),
            ["justify-content: center", "vertical-align: -0.1em", "font-weight: 500"]
        );
        // A var() in a line is its colour.
        assert_eq!(
            css("border var(--kind) 30%"),
            ["border: 1px solid color-mix(in srgb, var(--kind) 30%, transparent)"]
        );
        assert_eq!(css("text attr(data-n) \". \""), ["content: attr(data-n) \". \""]);
    }

    #[test]
    fn combinations_give_way() {
        let c = css("pad 2em card");
        assert_eq!(c.first().map(String::as_str), Some("padding: 1em 1.2em"));
        assert_eq!(c.last().map(String::as_str), Some("padding: 2em"));
        assert_eq!(
            css("label"),
            [
                "font: 700 0.75em/1.3 var(--doc-font-ui, system-ui, sans-serif)",
                "letter-spacing: 0.12em",
                "text-transform: uppercase"
            ]
        );
    }

    #[test]
    fn a_text_can_draw_itself_or_show_another() {
        assert_eq!(
            css("draw bar"),
            [
                "--draw: bar",
                "font-family: var(--draw-bar, \"Selfscribe bar\"), var(--doc-font, system-ui), sans-serif",
                "letter-spacing: 0",
                "font-feature-settings: \"calt\"",
                "white-space: nowrap"
            ]
        );
        assert_eq!(css("draw metric").len(), 4);
        assert_eq!(css("show \"→\"").first().map(String::as_str), Some("--show: \"→\""));
        assert_eq!(problems("draw bra"), ["unknown drawing 'bra'; did you mean 'bar'?"]);
        assert_eq!(problems("draw bold"), ["'draw' needs what to draw, as in 'draw bar'"]);
        assert!(problems("draw spaceship")[0].starts_with("unknown drawing 'spaceship'; there are bar, "));
        assert_eq!(problems("show").len(), 1);
        assert_eq!(css("drop 2"), ["--drop: 2"]);
        assert_eq!(css("drop never"), ["--drop: never"]);
        assert_eq!(problems("drop 9"), ["'drop' goes from 1 (first) to 5 (last), or 'never', not '9'"]);
        assert_eq!(problems("drop bold"), ["'drop' needs a step from 1 to 5, or 'never', as in 'drop 2'"]);
    }

    #[test]
    fn problems_say_what_to_do() {
        assert_eq!(problems("blod"), ["unknown style word 'blod'; did you mean 'bold'?"]);
        assert_eq!(
            problems("font-weight 600"),
            ["'font-weight' is CSS: write it with a colon, 'font-weight: 600'"]
        );
        assert_eq!(problems("size big"), ["'size' needs a size, as in 'size 1.2em'"]);
        assert_eq!(
            problems("sunset"),
            ["unknown style word 'sunset', and no colour of that name in the palette"]
        );
    }

    /// The editor's list (completion, hover cards, Help) names exactly the engine's words.
    #[test]
    fn the_editor_lists_the_same_words() {
        let path =
            concat!(env!("CARGO_MANIFEST_DIR"), "/../../../packages/selfscribe-cm6/src/style-words.ts");
        let Ok(ts) = std::fs::read_to_string(path) else { return };
        let mut listed: Vec<String> = Vec::new();
        for line in ts.lines().map(str::trim).filter(|l| l.starts_with("w('")) {
            let name = line.get(3..).and_then(|r| r.split('\'').next()).unwrap_or("");
            listed.push(name.to_string());
            if let Some(also) = line.split("also: [").nth(1).and_then(|r| r.split(']').next()) {
                listed.extend(
                    also.split(',')
                        .map(|a| a.trim().trim_matches('\'').to_string())
                        .filter(|a| !a.is_empty()),
                );
            }
        }
        listed.sort();
        let mut words: Vec<String> = WORDS.iter().map(|w| (*w).to_string()).collect();
        words.sort();
        assert_eq!(listed, words);
        // Each entry's example gives the CSS the card shows: `w('NAME', 'GROUP', 'DOC', 'EXAMPLE', 'CSS'`.
        for line in ts.lines().map(str::trim).filter(|l| l.starts_with("w('")) {
            let fields: Vec<&str> = line.get(3..).unwrap_or("").splitn(5, "', '").collect();
            let example = fields.get(3).copied().unwrap_or("");
            let shown = fields.get(4).and_then(|r| r.split('\'').next()).unwrap_or("");
            assert!(!example.is_empty() && !shown.is_empty(), "{line}");
            let mut want: Vec<&str> = shown.split("; ").collect();
            want.sort_unstable();
            let got = expand(&[(*example).to_string()], &|_| false);
            assert!(got.problems.is_empty(), "{example}: {:?}", got.problems);
            let mut got: Vec<&str> = got.css.iter().map(String::as_str).collect();
            got.sort_unstable();
            assert_eq!(got, want, "{example}");
        }
    }

    #[test]
    fn every_word_is_read() {
        for w in WORDS {
            let e = expand(&[(*w).to_string()], &|_| false);
            assert!(!e.css.is_empty() || !e.problems.is_empty(), "{w}");
            for p in &e.problems {
                assert!(p.contains("needs"), "{w}: {p}");
            }
        }
    }
}
