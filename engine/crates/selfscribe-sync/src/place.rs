//! A place: somewhere a folder's files are kept besides the folder itself (D181). Every kind
//! of storage is one small adapter of this trait; the engine (`run.rs`) knows nothing else.

use std::fmt;
use std::fs;
use std::io::Write as _;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

/// One file of a place. `path` is relative, with `/` between its parts.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Entry {
    pub path: String,
    pub size: u64,
    /// Changes whenever the file's content does (an ETag, or size and time). Compared for
    /// equality only, and only against what the same place said before.
    pub tag: String,
}

/// Why a place could not do what was asked. `Offline` is worth trying again; the others
/// are not.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum PlaceError {
    /// The file is not there.
    NotFound(String),
    /// The place does not know us: a wrong key, an expired sign-in.
    Auth(String),
    /// The place could not be reached, or answered that it is busy.
    Offline(String),
    /// The place said no, or said something that cannot be read.
    Other(String),
}

impl PlaceError {
    /// True when the same request may work a moment later.
    pub fn passing(&self) -> bool {
        matches!(self, PlaceError::Offline(_))
    }
}

impl fmt::Display for PlaceError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            PlaceError::NotFound(p) => write!(f, "{p} is not there"),
            PlaceError::Auth(m) => write!(f, "not signed in: {m}"),
            PlaceError::Offline(m) => write!(f, "could not reach it: {m}"),
            PlaceError::Other(m) => write!(f, "{m}"),
        }
    }
}

/// A place's four verbs. Paths are relative with `/`; `safe_path` holds for every path the
/// engine passes in, and the engine checks every path a place hands out.
pub trait Place {
    /// Every file, in any order. Folders are not listed: they exist where a file is in them.
    fn list(&mut self) -> Result<Vec<Entry>, PlaceError>;
    fn read(&mut self, path: &str) -> Result<Vec<u8>, PlaceError>;
    /// Writes the whole file, making the folders above it, and says what it now is. A reader
    /// never sees half a file where the storage can help it.
    fn write(&mut self, path: &str, data: &[u8]) -> Result<Entry, PlaceError>;
    /// Removes the file. A file already gone is not an error.
    fn remove(&mut self, path: &str) -> Result<(), PlaceError>;

    /// Sends what the run gave it, for a place that gathers its changes and sends them as
    /// one (a git repository: one commit, then a push). Called once the engine is done.
    fn finish(&mut self) -> Result<Finished, PlaceError> {
        Ok(Finished::Done)
    }

    /// True for a place that holds what it is given until `finish`. The record of a run with
    /// it is kept only once `finish` has gone through: kept before, the next run would take
    /// the place's older files for changes made there.
    fn gathers(&self) -> bool {
        false
    }
}

/// How `Place::finish` went.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Finished {
    /// Sent, or nothing to send.
    Done,
    /// The place took something else meanwhile and refused this run's changes; it has
    /// forgotten them, and the run goes again from what it holds now.
    Moved,
}

/// True for a relative path that stays inside its root: parts with `/` between them, none of
/// them empty, `.` or `..`, no backslash, colon or control character. A place that hands out
/// anything else is not followed there.
pub fn safe_path(path: &str) -> bool {
    !path.is_empty()
        && path.len() <= 1024
        && path.split('/').all(|part| {
            !part.is_empty()
                && part != "."
                && part != ".."
                && !part.chars().any(|c| c == '\\' || c == ':' || c.is_control())
                && !part.ends_with(' ')
                && !part.ends_with('.')
        })
}

/// Whether `name` ends in `.ext`, in any case (`NOTES.TMP` is a temporary file too).
fn has_extension(name: &str, ext: &str) -> bool {
    std::path::Path::new(name).extension().is_some_and(|e| e.eq_ignore_ascii_case(ext))
}

/// What is never synced: this engine's own state, the trash, version control, and the
/// droppings of other programs.
pub fn ignored(path: &str) -> bool {
    let first = path.split('/').next().unwrap_or("");
    let name = path.rsplit('/').next().unwrap_or("");
    matches!(first, ".selfscribe" | ".trash" | ".git")
        || path.split('/').any(|p| p == "node_modules")
        || name.starts_with("~$")
        || name.starts_with(".~")
        || has_extension(name, "tmp")
        || has_extension(name, "part")
        || matches!(name, ".DS_Store" | "Thumbs.db" | "desktop.ini")
}

/// A folder on this computer or on a share it can reach: the local side of every sync, and
/// a place of its own (a second disk, a network share, a folder another program syncs).
pub struct Folder {
    root: PathBuf,
}

impl Folder {
    pub fn new(root: impl Into<PathBuf>) -> Folder {
        Folder { root: root.into() }
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    fn at(&self, path: &str) -> Result<PathBuf, PlaceError> {
        if !safe_path(path) {
            return Err(PlaceError::Other(format!("'{path}' is not a path inside the folder")));
        }
        Ok(path.split('/').fold(self.root.clone(), |p, part| p.join(part)))
    }

    /// The file as it is on disk now, or `None` when it is not there.
    pub fn stat(&self, path: &str) -> Result<Option<Entry>, PlaceError> {
        let at = self.at(path)?;
        match fs::metadata(&at) {
            Ok(m) if m.is_file() => Ok(Some(entry_of(path, &m))),
            Ok(_) => Ok(None),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
            Err(e) => Err(io_error(&at, &e)),
        }
    }

    /// Moves the file into the folder's `.trash`, where the app's own deleted files go, under
    /// its own path. Nothing a sync removes here is lost.
    pub fn trash(&mut self, path: &str) -> Result<(), PlaceError> {
        let from = self.at(path)?;
        if !from.exists() {
            return Ok(());
        }
        let mut to = path.split('/').fold(self.root.join(".trash"), |p, part| p.join(part));
        // A file of that name already in the trash keeps its place: this one gets a number.
        let mut n = 1;
        while to.exists() {
            n += 1;
            let name = to.file_name().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
            to.set_file_name(format!("{name}.{n}"));
        }
        if let Some(dir) = to.parent() {
            fs::create_dir_all(dir).map_err(|e| io_error(dir, &e))?;
        }
        fs::rename(&from, &to).map_err(|e| io_error(&from, &e))
    }
}

fn io_error(at: &Path, e: &std::io::Error) -> PlaceError {
    match e.kind() {
        std::io::ErrorKind::NotFound => PlaceError::NotFound(at.display().to_string()),
        std::io::ErrorKind::PermissionDenied => {
            PlaceError::Other(format!("{} cannot be opened: {e}", at.display()))
        }
        _ => PlaceError::Other(format!("{}: {e}", at.display())),
    }
}

fn entry_of(path: &str, m: &fs::Metadata) -> Entry {
    let nanos = m.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map_or(0, |d| d.as_nanos());
    Entry { path: path.to_string(), size: m.len(), tag: format!("{}-{nanos}", m.len()) }
}

fn walk(dir: &Path, prefix: &str, out: &mut Vec<Entry>) -> Result<(), PlaceError> {
    let read = match fs::read_dir(dir) {
        Ok(r) => r,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(()),
        Err(e) => return Err(io_error(dir, &e)),
    };
    for item in read {
        let item = item.map_err(|e| io_error(dir, &e))?;
        let name = item.file_name().to_string_lossy().into_owned();
        let path = if prefix.is_empty() { name.clone() } else { format!("{prefix}/{name}") };
        if ignored(&path) || !safe_path(&path) {
            continue;
        }
        let kind = item.file_type().map_err(|e| io_error(&item.path(), &e))?;
        if kind.is_dir() {
            walk(&item.path(), &path, out)?;
        } else if kind.is_file() {
            let m = item.metadata().map_err(|e| io_error(&item.path(), &e))?;
            out.push(entry_of(&path, &m));
        }
    }
    Ok(())
}

impl Place for Folder {
    fn list(&mut self) -> Result<Vec<Entry>, PlaceError> {
        let mut out = Vec::new();
        walk(&self.root, "", &mut out)?;
        Ok(out)
    }

    fn read(&mut self, path: &str) -> Result<Vec<u8>, PlaceError> {
        let at = self.at(path)?;
        fs::read(&at).map_err(|e| io_error(&at, &e))
    }

    fn write(&mut self, path: &str, data: &[u8]) -> Result<Entry, PlaceError> {
        let at = self.at(path)?;
        if let Some(dir) = at.parent() {
            fs::create_dir_all(dir).map_err(|e| io_error(dir, &e))?;
        }
        // Written beside the file and moved over it: a reader sees the old file or the new.
        let name = at.file_name().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
        let part = at.with_file_name(format!(".~{name}.part"));
        let result = (|| {
            let mut f = fs::File::create(&part)?;
            f.write_all(data)?;
            f.sync_all()?;
            fs::rename(&part, &at)
        })();
        if let Err(e) = result {
            let _ = fs::remove_file(&part);
            return Err(io_error(&at, &e));
        }
        let m = fs::metadata(&at).map_err(|e| io_error(&at, &e))?;
        Ok(entry_of(path, &m))
    }

    fn remove(&mut self, path: &str) -> Result<(), PlaceError> {
        let at = self.at(path)?;
        match fs::remove_file(&at) {
            Ok(()) => Ok(()),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
            Err(e) => Err(io_error(&at, &e)),
        }
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]
mod tests {
    use super::*;

    #[test]
    fn paths_stay_inside() {
        for ok in ["a.self", "notes/a b.self", "a/b/c.csv", "é/ü.md"] {
            assert!(safe_path(ok), "{ok}");
        }
        for bad in ["", "/a", "a/", "a//b", "../a", "a/../b", "a/./b", "c:/a", "a\\b", "a/b.", "a /b", "a\nb"]
        {
            assert!(!safe_path(bad), "{bad}");
        }
    }

    #[test]
    fn what_is_left_out() {
        for yes in [
            ".selfscribe/state.json",
            ".trash/a.self",
            ".git/HEAD",
            "x/node_modules/y.js",
            "~$a.docx",
            "a/.~b.self.part",
            "a.tmp",
            "Thumbs.db",
        ] {
            assert!(ignored(yes), "{yes}");
        }
        for no in ["a.self", "notes/.hidden.md", "trash/a.self", "git.md"] {
            assert!(!ignored(no), "{no}");
        }
    }
}
