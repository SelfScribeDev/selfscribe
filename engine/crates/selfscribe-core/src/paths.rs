//! Import and include path classification and canonical keys (D17).
//!
//! The engine never touches the file system. It turns a path written in a document into a
//! canonical `/`-separated key relative to the project root and hands the key to the host.

use crate::templates;

/// What a `use` or `include` argument refers to.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum ImportTarget {
    /// A built-in template name such as `markdown`.
    Builtin(String),
    /// A bare name that is neither a built-in template nor a valid library name.
    UnknownBuiltin(String),
    /// A library rulebook name (D72); the resolver key is [`library_key`].
    Library(String),
    /// A path written inside a library rulebook, which has no directory (D72).
    Unresolvable(String),
    /// A `scheme://` URL, passed through unchanged.
    Remote(String),
    /// A canonical key for the resolver.
    Path(String),
}

/// Classifies `path` as written in the file whose key is `from_key` (D17).
#[allow(clippy::case_sensitive_file_extension_comparisons)] // the spec's `.self` rule is literal
pub fn classify(path: &str, from_key: &str) -> ImportTarget {
    let path = path.trim();
    if path.contains("://") {
        return ImportTarget::Remote(path.to_string());
    }
    if !path.contains('/') && !path.ends_with(".self") {
        return if templates::builtin(path).is_some() {
            ImportTarget::Builtin(path.to_string())
        } else if is_library_name(path) {
            ImportTarget::Library(path.to_string())
        } else {
            ImportTarget::UnknownBuiltin(path.to_string())
        };
    }
    if from_key.starts_with(LIBRARY_PREFIX) {
        return ImportTarget::Unresolvable(path.to_string());
    }
    ImportTarget::Path(join(from_key, path))
}

/// Prefix of library rulebook keys (D72).
pub const LIBRARY_PREFIX: &str = "lib:";

/// True for names that can be library rulebooks: `[A-Za-z0-9][A-Za-z0-9_-]*` (D72).
pub fn is_library_name(name: &str) -> bool {
    let mut bytes = name.bytes();
    bytes.next().is_some_and(|b| b.is_ascii_alphanumeric())
        && bytes.all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

/// The resolver key of library rulebook `name`: `lib:NAME` (D72).
pub fn library_key(name: &str) -> String {
    format!("{LIBRARY_PREFIX}{name}")
}

/// Joins `rel` onto the directory of `from_key` and normalises `.` and `..` segments.
/// A leading `/` makes `rel` root-relative. `..` above the root is kept.
pub fn join(from_key: &str, rel: &str) -> String {
    let mut segs: Vec<&str> = Vec::new();
    if let Some(root_rel) = rel.strip_prefix('/') {
        push_segments(&mut segs, root_rel);
    } else {
        if let Some((dir, _)) = from_key.rsplit_once('/') {
            push_segments(&mut segs, dir);
        }
        push_segments(&mut segs, rel);
    }
    segs.join("/")
}

/// An address written in the file `from_key`, rewritten to find the same file from the folder
/// of `to_key`: an included file's links and pictures are written from where it is (D49).
/// `None` when it stays as written: not a relative address (a scheme, `/`, `#`, `?`, empty),
/// both files in one folder, a file with no folder (a library rulebook, a built-in), or a
/// `to_key` above the root.
#[allow(clippy::case_sensitive_file_extension_comparisons)] // the spec's `.self` rule is literal
pub fn rebase(url: &str, from_key: &str, to_key: &str) -> Option<String> {
    let first = url.chars().next()?;
    if matches!(first, '/' | '\\' | '#' | '?') {
        return None;
    }
    // A scheme (`https:`, `mailto:`, `data:`): a `:` before any `/`, `?` or `#`.
    if url.find([':', '/', '?', '#']).is_some_and(|i| url.get(i..=i) == Some(":")) {
        return None;
    }
    let (from_dir, to_dir) = (dir_of(from_key), dir_of(to_key));
    if from_dir == to_dir {
        return None;
    }
    if from_key.starts_with(LIBRARY_PREFIX) || (!from_key.contains('/') && !from_key.ends_with(".self")) {
        return None;
    }
    if from_key.contains("://") {
        // A remote file: its addresses become absolute, the browser resolves `..` in them.
        return Some(format!("{from_dir}/{url}"));
    }
    let cut = url.find(['?', '#']).unwrap_or(url.len());
    let (path, rest) = (url.get(..cut)?, url.get(cut..)?);
    let target = join(from_key, path);
    let here: Vec<&str> = to_dir.split('/').filter(|s| !s.is_empty() && *s != ".").collect();
    if here.contains(&"..") {
        return None;
    }
    let there: Vec<&str> = target.split('/').filter(|s| !s.is_empty()).collect();
    let common = here.iter().zip(&there).take_while(|(a, b)| a == b).count();
    let mut segs: Vec<&str> = std::iter::repeat("..").take(here.len() - common).collect();
    segs.extend(there.iter().skip(common));
    let mut out = segs.join("/");
    if out.is_empty() {
        out.push('.');
    }
    if path.ends_with('/') {
        out.push('/');
    }
    out.push_str(rest);
    Some(out)
}

/// The folder part of a key (`a/b` of `a/b/c.self`); empty at the root.
fn dir_of(key: &str) -> &str {
    key.rsplit_once('/').map_or("", |(d, _)| d)
}

fn push_segments<'a>(segs: &mut Vec<&'a str>, path: &'a str) {
    for seg in path.split('/') {
        match seg {
            "" | "." => {}
            ".." => {
                if segs.last().is_some_and(|s| *s != "..") {
                    segs.pop();
                } else {
                    segs.push("..");
                }
            }
            s => segs.push(s),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn classify_kinds() {
        assert_eq!(classify("markdown", "doc.self"), ImportTarget::Builtin("markdown".into()));
        assert_eq!(classify("nosuch", "doc.self"), ImportTarget::Library("nosuch".into()));
        assert_eq!(classify("no such", "doc.self"), ImportTarget::UnknownBuiltin("no such".into()));
        assert_eq!(classify("./x.self", "lib:house"), ImportTarget::Unresolvable("./x.self".into()));
        assert_eq!(classify("comments", "lib:house"), ImportTarget::Builtin("comments".into()));
        assert_eq!(library_key("house"), "lib:house");
        assert!(!is_library_name("-x") && is_library_name("my-notes_2"));
        assert_eq!(
            classify("https://e.com/x.self", "doc.self"),
            ImportTarget::Remote("https://e.com/x.self".into())
        );
        assert_eq!(classify("./a.self", "doc.self"), ImportTarget::Path("a.self".into()));
        assert_eq!(classify("x.self", "doc.self"), ImportTarget::Path("x.self".into()));
    }

    #[test]
    fn rebase_reads_an_address_from_another_file() {
        let r = |url: &str, from: &str, to: &str| rebase(url, from, to);
        assert_eq!(r("img/a.png", "parts/b.self", "t.self").as_deref(), Some("parts/img/a.png"));
        assert_eq!(r("../a.self", "parts/b.self", "t.self").as_deref(), Some("a.self"));
        assert_eq!(r("a.png", "shared/b.self", "docs/t.self").as_deref(), Some("../shared/a.png"));
        assert_eq!(r("a.png", "docs/x/b.self", "docs/t.self").as_deref(), Some("x/a.png"));
        assert_eq!(r("../../up.png", "b.self", "docs/t.self").as_deref(), Some("../../../up.png"));
        assert_eq!(r("a.png?v=1#f", "p/b.self", "t.self").as_deref(), Some("p/a.png?v=1#f"));
        assert_eq!(r("dir/", "p/b.self", "t.self").as_deref(), Some("p/dir/"));
        assert_eq!(r("./", "p/b.self", "q/t.self").as_deref(), Some("../p/"));
        assert_eq!(r("a.png", "https://e.com/x/b.self", "t.self").as_deref(), Some("https://e.com/x/a.png"));
        // Same folder, no folder (a library rulebook, a built-in), a folder above the root,
        // or not a relative address: as written.
        for (url, from) in [
            ("./a.png", "docs/b.self"),
            ("https://x.y/", "p/b.self"),
            ("mailto:a@b.c", "p/b.self"),
            ("data:image/png;base64,AA", "p/b.self"),
            ("/root.png", "p/b.self"),
            ("//cdn.x/a.png", "p/b.self"),
            ("#top", "p/b.self"),
            ("?q=1", "p/b.self"),
            ("", "p/b.self"),
            ("a.png", "lib:house"),
            ("a.png", "markdown"),
        ] {
            assert_eq!(r(url, from, "docs/t.self"), None, "{url} from {from}");
        }
        assert_eq!(r("a.png", "p/b.self", "../t.self"), None);
    }

    #[test]
    fn join_normalises() {
        assert_eq!(join("sub/a.self", "./b.self"), "sub/b.self");
        assert_eq!(join("sub/a.self", "../top.self"), "top.self");
        assert_eq!(join("sub/deep/a.self", "../../x/./y.self"), "x/y.self");
        assert_eq!(join("a.self", "../up.self"), "../up.self");
        assert_eq!(join("sub/a.self", "/root.self"), "root.self");
    }
}
