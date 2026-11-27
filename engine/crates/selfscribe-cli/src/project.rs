//! Where a document lives: project root detection, its canonical key, the disk resolver
//! and the parse options built from them (D17, D18, D67, phase 2 contract "D: CLI").

use std::cell::RefCell;
use std::io::Read as _;
use std::path::{Component, Path, PathBuf};
use std::sync::OnceLock;

use selfscribe_core::{DefaultRules, Level, ParseOptions, Registry, Resolver};

use crate::error::CliError;

/// The project default rules file (05 §2, D18).
pub const PROJECT_FILE: &str = "selfscribe.self";
/// The key stdin input gets, under the current directory.
pub const STDIN_NAME: &str = "stdin.self";

/// A document to parse: where it is and what the engine calls it.
#[derive(Clone, Debug)]
pub struct Located {
    /// Absolute project root.
    pub root: PathBuf,
    /// Canonical key of the document relative to the root, `/`-separated.
    pub key: String,
    /// Absolute path of the file (`<cwd>/stdin.self` for stdin).
    pub file: PathBuf,
    /// True when the source comes from stdin.
    pub stdin: bool,
    /// The argument as the user wrote it (`-` for stdin), for messages.
    pub shown: String,
}

/// Locates `arg` (a path, or `-` for stdin) and its project root. `root` is `--root DIR`.
pub fn locate(arg: &str, root: Option<&str>) -> Result<Located, CliError> {
    let cwd = current_dir()?;
    let stdin = arg == "-";
    let file = if stdin { cwd.join(STDIN_NAME) } else { absolute(&cwd, Path::new(arg)) };
    let root = match root {
        Some(r) => absolute(&cwd, Path::new(r)),
        None => detect_root(&file, &cwd),
    };
    let key = key_of(&root, &file).ok_or_else(|| {
        CliError::Usage(format!("'{arg}' is not inside the project root '{}'", root.display()))
    })?;
    Ok(Located { root, key, file, stdin, shown: arg.to_string() })
}

/// The project root for a server with no input file: `--root`, else detection from the
/// current directory as if the document were `<cwd>/document.self`.
pub fn server_root(root: Option<&str>) -> Result<PathBuf, CliError> {
    let cwd = current_dir()?;
    Ok(match root {
        Some(r) => absolute(&cwd, Path::new(r)),
        None => detect_root(&cwd.join("document.self"), &cwd),
    })
}

fn current_dir() -> Result<PathBuf, CliError> {
    std::env::current_dir().map_err(|e| CliError::Io(format!("cannot read the current directory: {e}")))
}

/// The nearest ancestor of `file` containing `selfscribe.self`, else `cwd` if the file is
/// inside it, else the file's directory.
pub fn detect_root(file: &Path, cwd: &Path) -> PathBuf {
    let dir = file.parent().unwrap_or(file);
    if let Some(found) = dir.ancestors().find(|d| d.join(PROJECT_FILE).is_file()) {
        return found.to_path_buf();
    }
    if file.starts_with(cwd) {
        return cwd.to_path_buf();
    }
    dir.to_path_buf()
}

/// `path` made absolute against `cwd`, with `.` and `..` removed lexically.
pub fn absolute(cwd: &Path, path: &Path) -> PathBuf {
    let joined = if path.is_absolute() { path.to_path_buf() } else { cwd.join(path) };
    let mut out = PathBuf::new();
    for c in joined.components() {
        match c {
            Component::CurDir => {}
            Component::ParentDir => {
                if !out.pop() {
                    out.push(c);
                }
            }
            c => out.push(c),
        }
    }
    out
}

/// The `/`-separated key of `file` relative to `root`, if it is inside it.
pub fn key_of(root: &Path, file: &Path) -> Option<String> {
    let rel = file.strip_prefix(root).ok()?;
    let mut segs = Vec::new();
    for c in rel.components() {
        match c {
            Component::Normal(s) => segs.push(s.to_string_lossy().into_owned()),
            _ => return None,
        }
    }
    if segs.is_empty() {
        return None;
    }
    Some(segs.join("/"))
}

/// The file a canonical key names under `root`, or `None` if the key may not be read:
/// remote keys, `..` segments (D67), and anything that is not a plain file name segment.
pub fn key_path(root: &Path, key: &str) -> Option<PathBuf> {
    if key.is_empty() || key.contains("://") {
        return None;
    }
    let mut path = root.to_path_buf();
    for seg in key.split('/') {
        // `.`, `..`, and on Windows `.. ` and `...` (Win32 trims trailing dots and spaces).
        let bare = seg.trim_end_matches([' ', '.']);
        if bare.is_empty() || seg.contains(['\\', ':', '\0']) || reserved_device(bare) {
            return None;
        }
        path.push(seg);
    }
    Some(path)
}

/// Windows device names (`CON`, `NUL`, `COM1`...) must never be opened as documents.
fn reserved_device(seg: &str) -> bool {
    if !cfg!(windows) {
        return false;
    }
    let stem = seg.split('.').next().unwrap_or(seg).trim_end().to_ascii_uppercase();
    matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL" | "CONIN$" | "CONOUT$")
        || (stem.len() == 4
            && (stem.starts_with("COM") || stem.starts_with("LPT"))
            && stem.chars().nth(3).is_some_and(|c| c.is_ascii_digit()))
}

/// `--library DIR`, if given (set once per process).
static LIBRARY: OnceLock<PathBuf> = OnceLock::new();

/// Records `--library DIR` for library rulebook lookups (D72). Only the first call counts.
pub fn set_library(dir: Option<&str>) {
    if let Some(d) = dir {
        let _ = LIBRARY.set(PathBuf::from(d));
    }
}

/// The library folder: `--library`, else `$SELFSCRIBE_LIBRARY`, else `~/.selfscribe/rulebooks`.
pub fn library_dir() -> Option<PathBuf> {
    if let Some(d) = LIBRARY.get() {
        return Some(d.clone());
    }
    if let Some(d) = std::env::var_os("SELFSCRIBE_LIBRARY").filter(|d| !d.is_empty()) {
        return Some(PathBuf::from(d));
    }
    let home = std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME"))?;
    Some(PathBuf::from(home).join(".selfscribe").join("rulebooks"))
}

/// The file of library rulebook `lib:NAME`, if the name is valid (D72).
pub fn library_path(key: &str) -> Option<PathBuf> {
    let name = key.strip_prefix(selfscribe_core::paths::LIBRARY_PREFIX)?;
    if !selfscribe_core::paths::is_library_name(name) {
        return None;
    }
    Some(library_dir()?.join(format!("{name}.self")))
}

/// Reads imports from disk under a root, remembering every key asked for (for `watch`).
#[derive(Debug)]
pub struct DiskResolver {
    root: PathBuf,
    asked: RefCell<Vec<String>>,
}

impl DiskResolver {
    /// A resolver for files under `root`.
    pub fn new(root: &Path) -> Self {
        DiskResolver { root: root.to_path_buf(), asked: RefCell::new(Vec::new()) }
    }

    /// Every key the engine asked for, in order, without duplicates.
    pub fn asked(&self) -> Vec<String> {
        self.asked.borrow().clone()
    }
}

impl Resolver for DiskResolver {
    fn resolve(&self, key: &str) -> Option<String> {
        {
            let mut asked = self.asked.borrow_mut();
            if !asked.iter().any(|k| k == key) {
                asked.push(key.to_string());
            }
        }
        let path = match library_path(key) {
            Some(p) => p,
            None => key_path(&self.root, key)?,
        };
        if !path.is_file() {
            return None;
        }
        let bytes = std::fs::read(path).ok()?;
        Some(String::from_utf8_lossy(&bytes).into_owned())
    }
}

/// Engine-side choices a host makes (03 §5); the CLI keeps the conformance defaults.
#[derive(Clone, Debug, Default)]
pub struct Host {
    pub forms: bool,
    pub unsafe_html: bool,
    pub allow_re: bool,
    pub vars: Vec<(String, String)>,
    pub external_plugins: Vec<String>,
}

/// Parse options for the document `key` under `root`: disk resolver, built-in plugins,
/// and `selfscribe.self` at the root as the project default (D18) unless it is the document.
pub fn options<'a>(
    root: &Path,
    key: &str,
    resolver: &'a DiskResolver,
    registry: &'a Registry,
    host: &Host,
) -> ParseOptions<'a> {
    let mut defaults = Vec::new();
    if key != PROJECT_FILE && root.join(PROJECT_FILE).is_file() {
        defaults.push(DefaultRules { key: PROJECT_FILE.to_string(), level: Level::Project });
    }
    ParseOptions {
        path: key.to_string(),
        resolver: Some(resolver),
        plugins: Some(registry),
        external_plugins: host.external_plugins.clone(),
        allow_re: host.allow_re,
        allow_remote: false,
        unsafe_html: host.unsafe_html,
        forms: host.forms,
        vars: host.vars.clone(),
        defaults,
    }
}

/// The raw bytes of a located document (stdin or file).
pub fn read_source(loc: &Located) -> Result<Vec<u8>, CliError> {
    if loc.stdin {
        let mut buf = Vec::new();
        std::io::stdin()
            .lock()
            .read_to_end(&mut buf)
            .map_err(|e| CliError::Io(format!("cannot read stdin: {e}")))?;
        Ok(buf)
    } else {
        std::fs::read(&loc.file).map_err(|e| CliError::io("read", Path::new(&loc.shown), &e))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keys_refuse_escapes() {
        let root = Path::new("r");
        assert_eq!(key_path(root, "a/b.self"), Some(root.join("a").join("b.self")));
        for bad in
            ["", "../x.self", "a/../b.self", "./a", "a//b", "a\\..\\b", "c:/x", "http://x/y", "a/.. /b"]
        {
            assert_eq!(key_path(root, bad), None, "{bad}");
        }
        if cfg!(windows) {
            assert_eq!(key_path(root, "con.self"), None);
            assert_eq!(key_path(root, "a/COM1"), None);
            assert!(key_path(root, "console.self").is_some());
        }
    }

    #[test]
    fn absolute_and_key() {
        let cwd = if cfg!(windows) { PathBuf::from("C:\\w\\p") } else { PathBuf::from("/w/p") };
        let f = absolute(&cwd, Path::new("./sub/../a/b.self"));
        assert_eq!(f, cwd.join("a").join("b.self"));
        assert_eq!(key_of(&cwd, &f).as_deref(), Some("a/b.self"));
        assert_eq!(key_of(&cwd.join("x"), &f), None);
        assert_eq!(key_of(&cwd, &cwd), None);
    }
}
