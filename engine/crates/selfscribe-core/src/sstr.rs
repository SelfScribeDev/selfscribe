//! `Str`: an immutable string that keeps up to 22 bytes inline and shares longer text.
//!
//! Node targets (`p`, `strong`) and most text pieces between inline matches are short, so
//! building an AST mostly avoids the heap. Same size as `String` (24 bytes), cheap to clone.

use std::fmt;
use std::ops::Deref;
use std::sync::Arc;

const INLINE: usize = 22;

#[derive(Clone)]
enum Repr {
    Inline { len: u8, buf: [u8; INLINE] },
    Heap(Arc<str>),
}

/// An immutable UTF-8 string with small-string optimisation.
#[derive(Clone)]
pub struct Str(Repr);

impl Str {
    /// The empty string.
    pub const fn new() -> Self {
        Str(Repr::Inline { len: 0, buf: [0; INLINE] })
    }

    /// Copies `s`, inline when it fits.
    pub fn copy_from(s: &str) -> Self {
        let bytes = s.as_bytes();
        if bytes.len() <= INLINE {
            let mut buf = [0u8; INLINE];
            if let Some(dst) = buf.get_mut(..bytes.len()) {
                dst.copy_from_slice(bytes);
            }
            Str(Repr::Inline { len: bytes.len() as u8, buf })
        } else {
            Str(Repr::Heap(Arc::from(s)))
        }
    }

    /// The text.
    pub fn as_str(&self) -> &str {
        match &self.0 {
            Repr::Inline { len, buf } => {
                buf.get(..*len as usize).and_then(|b| std::str::from_utf8(b).ok()).unwrap_or("")
            }
            Repr::Heap(s) => s,
        }
    }
}

impl Default for Str {
    fn default() -> Self {
        Str::new()
    }
}

impl Deref for Str {
    type Target = str;
    fn deref(&self) -> &str {
        self.as_str()
    }
}

impl AsRef<str> for Str {
    fn as_ref(&self) -> &str {
        self.as_str()
    }
}

impl std::borrow::Borrow<str> for Str {
    fn borrow(&self) -> &str {
        self.as_str()
    }
}

impl From<&str> for Str {
    fn from(s: &str) -> Self {
        Str::copy_from(s)
    }
}

impl From<&String> for Str {
    fn from(s: &String) -> Self {
        Str::copy_from(s)
    }
}

impl From<String> for Str {
    fn from(s: String) -> Self {
        if s.len() <= INLINE {
            Str::copy_from(&s)
        } else {
            Str(Repr::Heap(Arc::from(s)))
        }
    }
}

impl From<Str> for String {
    fn from(s: Str) -> Self {
        s.as_str().to_string()
    }
}

impl PartialEq for Str {
    fn eq(&self, other: &Str) -> bool {
        self.as_str() == other.as_str()
    }
}

impl Eq for Str {}

impl PartialEq<str> for Str {
    fn eq(&self, other: &str) -> bool {
        self.as_str() == other
    }
}

impl PartialEq<&str> for Str {
    fn eq(&self, other: &&str) -> bool {
        self.as_str() == *other
    }
}

impl PartialEq<String> for Str {
    fn eq(&self, other: &String) -> bool {
        self.as_str() == other.as_str()
    }
}

impl PartialEq<Str> for &str {
    fn eq(&self, other: &Str) -> bool {
        *self == other.as_str()
    }
}

impl PartialEq<Str> for str {
    fn eq(&self, other: &Str) -> bool {
        self == other.as_str()
    }
}

impl std::hash::Hash for Str {
    fn hash<H: std::hash::Hasher>(&self, state: &mut H) {
        self.as_str().hash(state);
    }
}

impl fmt::Debug for Str {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        fmt::Debug::fmt(self.as_str(), f)
    }
}

impl fmt::Display for Str {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn inline_and_heap_round_trip() {
        let short = Str::from("strong");
        let long = Str::from("a considerably longer piece of text");
        assert_eq!(short, "strong");
        assert_eq!(long.as_str(), "a considerably longer piece of text");
        assert_eq!(Str::from(String::from("é🎉")), "é🎉");
        assert_eq!(Str::default(), "");
        assert_eq!(std::mem::size_of::<Str>(), 24);
        assert_eq!(format!("{short}|{short:?}"), "strong|\"strong\"");
        assert_eq!(long.clone(), long);
    }
}
