//! Element, attribute, URL and CSS policy (ARCHITECTURE "Security", D42, D43).
//! Every check here runs at parse time so diagnostics come from `parse` (D58).

/// Elements a rule may target (D43).
pub const ALLOWED_ELEMENTS: &[&str] = &[
    "a",
    "abbr",
    "address",
    "article",
    "aside",
    "b",
    "bdi",
    "bdo",
    "blockquote",
    "br",
    "caption",
    "cite",
    "code",
    "col",
    "colgroup",
    "data",
    "dd",
    "del",
    "details",
    "dfn",
    "div",
    "dl",
    "dt",
    "em",
    "figcaption",
    "figure",
    "footer",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "header",
    "hgroup",
    "hr",
    "i",
    "img",
    "input",
    "ins",
    "kbd",
    "label",
    "li",
    "main",
    "mark",
    "nav",
    "ol",
    "p",
    "pre",
    "q",
    "rp",
    "rt",
    "ruby",
    "s",
    "samp",
    "section",
    "small",
    "span",
    "strong",
    "sub",
    "summary",
    "sup",
    "table",
    "tbody",
    "td",
    "tfoot",
    "th",
    "thead",
    "time",
    "tr",
    "u",
    "ul",
    "wbr",
];

/// Elements refused unless the host sets `unsafe_html` (04 §1).
pub const REFUSED_ELEMENTS: &[&str] =
    &["script", "iframe", "object", "embed", "style", "link", "meta", "base", "form"];

/// Void elements: written `<x>`, never with content (D39).
pub const VOID_ELEMENTS: &[&str] = &["area", "br", "col", "hr", "img", "input", "wbr"];

/// Attributes holding URLs (D43).
pub const URL_ATTRIBUTES: &[&str] = &["href", "src", "cite", "poster", "background", "longdesc"];

const DENIED_ATTRIBUTES: &[&str] = &["srcdoc", "formaction", "action", "http-equiv", "xmlns"];
const SAFE_SCHEMES: &[&str] = &["http", "https", "mailto", "tel", "ftp"];
const IMAGE_DATA: &[&str] = &[
    "data:image/png",
    "data:image/gif",
    "data:image/jpeg",
    "data:image/webp",
    "data:image/avif",
    "data:image/svg+xml",
];
const CSS_DENY: &[&str] =
    &["url(", "image(", "image-set(", "expression(", "javascript:", "@", "\\", "<", ">", "{", "}"];

/// Result of checking a target name against the element policy.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ElementCheck {
    Allowed,
    /// In `REFUSED_ELEMENTS` and `unsafe_html` is off.
    Refused,
    Unknown,
}

/// Classifies an element name (D43).
pub fn check_element(name: &str, unsafe_html: bool) -> ElementCheck {
    if ALLOWED_ELEMENTS.contains(&name) {
        ElementCheck::Allowed
    } else if REFUSED_ELEMENTS.contains(&name) {
        if unsafe_html {
            ElementCheck::Allowed
        } else {
            ElementCheck::Refused
        }
    } else {
        ElementCheck::Unknown
    }
}

/// True for void elements.
pub fn is_void(name: &str) -> bool {
    VOID_ELEMENTS.contains(&name)
}

/// Attribute name policy: `[a-z][a-z0-9-]*`, no `on*`, no dangerous names (D43).
pub fn attr_name_allowed(name: &str) -> bool {
    let mut chars = name.chars();
    let first_ok = chars.next().is_some_and(|c| c.is_ascii_lowercase());
    first_ok
        && chars.all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
        && !name.starts_with("on")
        && !DENIED_ATTRIBUTES.contains(&name)
}

/// True if `name` is a URL attribute.
pub fn is_url_attr(name: &str) -> bool {
    URL_ATTRIBUTES.contains(&name)
}

/// URL policy for URL attributes (D43). `element` is the target the attribute is on.
pub fn url_allowed(attr: &str, element: &str, value: &str) -> bool {
    // Allocation-free: walk the value once, ignoring ASCII whitespace and control characters.
    let mut cleaned = value.bytes().filter(|b| !b.is_ascii_whitespace() && !b.is_ascii_control());
    let mut head = [0u8; 16];
    let mut n = 0usize;
    loop {
        match cleaned.next() {
            None => return true, // no ':' at all: relative
            Some(b':') => break,
            Some(b'/' | b'?' | b'#') => return true, // ':' after a path char: relative
            Some(b) => {
                // Keep scanning past the buffer: a long run with no ':' is a relative path.
                if let Some(slot) = head.get_mut(n) {
                    *slot = b.to_ascii_lowercase();
                }
                n += 1;
            }
        }
    }
    // A scheme longer than the buffer is none of the allowed ones.
    let Some(scheme) = head.get(..n) else { return false };
    if SAFE_SCHEMES.iter().any(|s| s.as_bytes() == scheme) {
        return true;
    }
    if scheme == b"data" && attr == "src" && element == "img" {
        let rest: Vec<u8> = cleaned.take(24).map(|b| b.to_ascii_lowercase()).collect();
        return IMAGE_DATA.iter().any(|p| {
            let mime = p.as_bytes().get(5..).unwrap_or(&[]); // after "data:"
            rest.strip_prefix(mime).is_some_and(|r| r.first().is_some_and(|&c| c == b';' || c == b','))
        });
    }
    false
}

/// Splits CSS declarations on `;` outside quotes and parentheses; trims; drops empties (D41).
pub fn split_css_decls(css: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut cur = String::new();
    let mut quote: Option<char> = None;
    let mut depth = 0u32;
    for c in css.chars() {
        match quote {
            Some(q) => {
                if c == q {
                    quote = None;
                }
                cur.push(c);
            }
            None => match c {
                '"' | '\'' => {
                    quote = Some(c);
                    cur.push(c);
                }
                '(' => {
                    depth += 1;
                    cur.push(c);
                }
                ')' => {
                    depth = depth.saturating_sub(1);
                    cur.push(c);
                }
                ';' if depth == 0 => {
                    let t = cur.trim();
                    if !t.is_empty() {
                        out.push(t.to_string());
                    }
                    cur.clear();
                }
                _ => cur.push(c),
            },
        }
    }
    let t = cur.trim();
    if !t.is_empty() {
        out.push(t.to_string());
    }
    out
}

/// True if a CSS declaration cannot fetch or escape its context (D42).
pub fn css_decl_safe(decl: &str) -> bool {
    let lower = decl.to_ascii_lowercase();
    !CSS_DENY.iter().any(|bad| lower.contains(bad))
}

/// True if a `style` attribute value is safe (every declaration safe, D42).
pub fn style_attr_safe(value: &str) -> bool {
    split_css_decls(value).iter().all(|d| css_decl_safe(d)) && css_decl_safe(value)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn elements() {
        assert_eq!(check_element("p", false), ElementCheck::Allowed);
        assert_eq!(check_element("script", false), ElementCheck::Refused);
        assert_eq!(check_element("script", true), ElementCheck::Allowed);
        assert_eq!(check_element("blink", false), ElementCheck::Unknown);
        assert!(is_void("img") && !is_void("p"));
    }

    #[test]
    fn attribute_names() {
        assert!(attr_name_allowed("href"));
        assert!(attr_name_allowed("data-k"));
        assert!(!attr_name_allowed("onclick"));
        assert!(!attr_name_allowed("Title"));
        assert!(!attr_name_allowed("srcdoc"));
        assert!(!attr_name_allowed(""));
        assert!(!attr_name_allowed("9a"));
    }

    #[test]
    fn urls() {
        assert!(url_allowed("href", "a", "/ok?q=1"));
        assert!(url_allowed("href", "a", "https://x.y/"));
        assert!(url_allowed("href", "a", "mailto:x@y.z"));
        assert!(url_allowed("href", "a", "a/b:c"));
        assert!(url_allowed("href", "a", "HTTPS://X.Y/"));
        assert!(url_allowed("href", "a", "04-targets-plugins.html"));
        assert!(!url_allowed("href", "a", "averyveryverylongscheme-x:y"));
        assert!(url_allowed("href", "a", "java&#10;script:x"));
        assert!(!url_allowed("href", "a", "javascript:x"));
        assert!(!url_allowed("href", "a", "JAVASCRIPT:y"));
        assert!(!url_allowed("href", "a", " java\tscript:z"));
        assert!(!url_allowed("href", "a", "data:text/html,x"));
        assert!(url_allowed("src", "img", "data:image/png;base64,AAAA"));
        assert!(!url_allowed("src", "img", "data:text/html,x"));
        assert!(!url_allowed("href", "a", "data:image/png;base64,AAAA"));
    }

    #[test]
    fn css() {
        assert_eq!(
            split_css_decls("color: red; background: url(a;b); ; x: \"a;b\""),
            vec!["color: red", "background: url(a;b)", "x: \"a;b\""]
        );
        assert!(css_decl_safe("color: red"));
        assert!(!css_decl_safe("background: URL(x)"));
        assert!(!css_decl_safe("@import \"x\""));
        assert!(style_attr_safe("color: blue"));
        assert!(!style_attr_safe("color: x;background:url(e)"));
    }
}
