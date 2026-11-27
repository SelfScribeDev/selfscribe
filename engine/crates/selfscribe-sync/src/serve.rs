//! The other end of a bridge (D271): a folder answering another device's engine. What it
//! answers is bounded: only paths inside the folder, never what is not synced (its trash, the
//! app's own record), files up to `MAX_FILE`, moved in pieces whose whole is checked against
//! its SHA-256, written beside the file and moved over it, and removed into the folder's trash.

use crate::place::{ignored, safe_path, Entry, Folder, Place, PlaceError};
use crate::run::hash_of;
use std::collections::HashMap;
use std::path::Path;
use std::time::{Duration, Instant};

/// The largest piece of a file moved at once: with its header and the seal it fits in one
/// message of a relay on Cloudflare (1 MiB).
pub const PIECE: usize = 512 * 1024;
/// The largest file a device sends or takes. The engine holds a file whole while it syncs it.
pub const MAX_FILE: u64 = 256 * 1024 * 1024;
/// A file being sent in pieces is forgotten when no piece came for this long.
const STALE: Duration = Duration::from_secs(600);
/// At most this many files arrive in pieces at once.
const MAX_ARRIVING: usize = 4;

/// One piece of a file: the whole file's size and hash, where the piece starts, and its bytes.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Piece {
    pub size: u64,
    pub hash: String,
    pub at: u64,
    pub data: Vec<u8>,
}

/// A file read whole for the pieces asked of it, so all of them are of one version.
struct Held {
    path: String,
    data: Vec<u8>,
    hash: String,
}

/// A file arriving in pieces.
struct Arriving {
    size: u64,
    hash: String,
    data: Vec<u8>,
    at: Instant,
}

/// A folder as another device's engine sees it.
pub struct Served {
    folder: Folder,
    held: Option<Held>,
    arriving: HashMap<String, Arriving>,
}

/// A path another device may name: inside the folder, and synced.
fn check(path: &str) -> Result<(), PlaceError> {
    if !safe_path(path) || ignored(path) {
        return Err(PlaceError::Other(format!("'{path}' is not a file this folder syncs")));
    }
    Ok(())
}

fn is_hash(hash: &str) -> bool {
    hash.len() == 64 && hash.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

impl Served {
    pub fn new(root: &Path) -> Served {
        Served { folder: Folder::new(root), held: None, arriving: HashMap::new() }
    }

    pub fn root(&self) -> &Path {
        self.folder.root()
    }

    /// Every file the folder syncs.
    pub fn list(&mut self) -> Result<Vec<Entry>, PlaceError> {
        self.folder.list()
    }

    /// The piece of `path` that starts at `at`, at most `most` bytes. A read from 0 reads the
    /// file afresh; the pieces after it are of that same version.
    pub fn read(&mut self, path: &str, at: u64, most: usize) -> Result<Piece, PlaceError> {
        check(path)?;
        let most = most.clamp(1, PIECE);
        let fresh = at == 0 || !matches!(&self.held, Some(h) if h.path == path);
        if fresh {
            if at != 0 {
                return Err(PlaceError::Other(format!(
                    "{path} changed while it was read: read it again from the start"
                )));
            }
            let size = self.folder.stat(path)?.ok_or_else(|| PlaceError::NotFound(path.to_string()))?.size;
            if size > MAX_FILE {
                return Err(PlaceError::Other(format!(
                    "{path} is larger than a device sends ({} MB)",
                    MAX_FILE / 1024 / 1024
                )));
            }
            let data = self.folder.read(path)?;
            let hash = hash_of(&data);
            self.held = Some(Held { path: path.to_string(), data, hash });
        }
        let held = self.held.as_ref().ok_or_else(|| PlaceError::Other("nothing is being read".into()))?;
        let size = held.data.len() as u64;
        if at > size {
            return Err(PlaceError::Other(format!("{path} is not that long")));
        }
        let start = usize::try_from(at).map_err(|_| PlaceError::Other("too far".into()))?;
        let end = start.saturating_add(most).min(held.data.len());
        let piece = Piece {
            size,
            hash: held.hash.clone(),
            at,
            data: held.data.get(start..end).unwrap_or_default().to_vec(),
        };
        // The last piece given: the file need not be held any more.
        if end == held.data.len() {
            self.held = None;
        }
        Ok(piece)
    }

    /// Takes the piece of `path` that starts at `at`, of a file of `size` bytes whose SHA-256 is
    /// `hash`. Pieces come in order. With the last, the whole is checked and written (beside
    /// the file, then moved over it), and what the file now is comes back.
    pub fn write(
        &mut self,
        path: &str,
        at: u64,
        size: u64,
        hash: &str,
        data: &[u8],
    ) -> Result<Option<Entry>, PlaceError> {
        check(path)?;
        if size > MAX_FILE {
            return Err(PlaceError::Other(format!(
                "{path} is larger than a device takes ({} MB)",
                MAX_FILE / 1024 / 1024
            )));
        }
        if !is_hash(hash) || data.len() > PIECE {
            return Err(PlaceError::Other("that is not a piece of a file".into()));
        }
        let now = Instant::now();
        self.arriving.retain(|_, a| now.duration_since(a.at) < STALE);
        if at == 0 {
            if !self.arriving.contains_key(path) && self.arriving.len() >= MAX_ARRIVING {
                return Err(PlaceError::Offline("too many files are arriving at once".into()));
            }
            let room = usize::try_from(size).unwrap_or(0).min(PIECE * 4);
            self.arriving.insert(
                path.to_string(),
                Arriving { size, hash: hash.to_string(), data: Vec::with_capacity(room), at: now },
            );
        }
        let Some(a) = self.arriving.get_mut(path) else {
            return Err(PlaceError::Other(format!(
                "{path}: a piece came without its start: send it again from the start"
            )));
        };
        if a.size != size || a.hash != hash || a.data.len() as u64 != at {
            self.arriving.remove(path);
            return Err(PlaceError::Other(format!(
                "{path}: the pieces came out of order: send it again from the start"
            )));
        }
        if a.data.len() as u64 + data.len() as u64 > size {
            self.arriving.remove(path);
            return Err(PlaceError::Other(format!("{path}: more came than was said")));
        }
        a.data.extend_from_slice(data);
        a.at = now;
        if (a.data.len() as u64) < size {
            return Ok(None);
        }
        let Some(done) = self.arriving.remove(path) else { return Ok(None) };
        if hash_of(&done.data) != done.hash {
            return Err(PlaceError::Other(format!("{path} did not arrive whole: send it again")));
        }
        self.folder.write(path, &done.data).map(Some)
    }

    /// Moves the file into the folder's trash. A file already gone is not an error.
    pub fn remove(&mut self, path: &str) -> Result<(), PlaceError> {
        check(path)?;
        self.arriving.remove(path);
        self.folder.trash(path)
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]
mod tests {
    use super::*;
    use std::fs;

    fn temp(name: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("selfscribe-served-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn only_synced_paths_inside_the_folder_are_answered() {
        let root = temp("paths");
        let outside = root.parent().unwrap().join(format!("selfscribe-outside-{}.self", std::process::id()));
        fs::write(&outside, "secret").unwrap();
        fs::create_dir_all(root.join(".selfscribe").join("sync")).unwrap();
        fs::write(root.join(".selfscribe").join("sync").join("manifest.json"), "{}").unwrap();
        let mut s = Served::new(&root);
        let h = hash_of(b"x");
        let name = outside.file_name().unwrap().to_string_lossy().to_string();
        for bad in [
            format!("../{name}"),
            "/etc/passwd".into(),
            "C:/Windows/win.ini".into(),
            "a\\..\\b".into(),
            ".selfscribe/sync/manifest.json".into(),
            ".trash/a.self".into(),
            ".git/config".into(),
            "a/node_modules/x.js".into(),
            String::new(),
        ] {
            assert!(s.read(&bad, 0, 10).is_err(), "read {bad}");
            assert!(s.write(&bad, 0, 1, &h, b"x").is_err(), "write {bad}");
            assert!(s.remove(&bad).is_err(), "remove {bad}");
        }
        assert_eq!(fs::read_to_string(&outside).unwrap(), "secret");
        assert_eq!(
            fs::read_to_string(root.join(".selfscribe").join("sync").join("manifest.json")).unwrap(),
            "{}"
        );
        // The app's own record is not listed either.
        fs::write(root.join("a.self"), "a").unwrap();
        assert_eq!(s.list().unwrap().iter().map(|e| e.path.as_str()).collect::<Vec<_>>(), vec!["a.self"]);
        let _ = fs::remove_file(outside);
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn a_file_goes_in_pieces_and_is_checked_whole() {
        let root = temp("pieces");
        let mut s = Served::new(&root);
        let data: Vec<u8> = (0..10_000_u32).map(|i| (i % 7) as u8).collect();
        let hash = hash_of(&data);
        // Out of order, or without its start: refused, and nothing is written.
        assert!(s.write("n/b.bin", 4000, 10_000, &hash, &data[4000..8000]).is_err());
        assert_eq!(s.write("n/b.bin", 0, 10_000, &hash, &data[..4000]).unwrap(), None);
        assert!(s.write("n/b.bin", 8000, 10_000, &hash, &data[8000..]).is_err());
        assert!(!root.join("n").join("b.bin").exists());
        // In order: written once whole, and what it now is comes back.
        assert_eq!(s.write("n/b.bin", 0, 10_000, &hash, &data[..4000]).unwrap(), None);
        assert_eq!(s.write("n/b.bin", 4000, 10_000, &hash, &data[4000..8000]).unwrap(), None);
        assert!(!root.join("n").join("b.bin").exists(), "not before the last piece");
        let entry = s.write("n/b.bin", 8000, 10_000, &hash, &data[8000..]).unwrap().unwrap();
        assert_eq!((entry.path.as_str(), entry.size), ("n/b.bin", 10_000));
        assert_eq!(fs::read(root.join("n").join("b.bin")).unwrap(), data);
        // A whole that does not match its hash is not written over what is there.
        let wrong = hash_of(b"something else");
        assert_eq!(s.write("n/b.bin", 0, 3, &wrong, b"ab").unwrap(), None);
        assert!(s.write("n/b.bin", 2, 3, &wrong, b"c").is_err());
        assert_eq!(fs::read(root.join("n").join("b.bin")).unwrap(), data);
        // More than was said, a piece too big, a file too big, a hash that is none.
        assert!(s.write("c.bin", 0, 2, &hash_of(b"ab"), b"abc").is_err());
        assert!(s.write("c.bin", 0, (PIECE + 1) as u64, &hash, &vec![0; PIECE + 1]).is_err());
        assert!(s.write("c.bin", 0, MAX_FILE + 1, &hash, b"a").is_err());
        assert!(s.write("c.bin", 0, 1, "not-a-hash", b"a").is_err());
        // An empty file is one piece of nothing.
        assert!(s.write("empty.txt", 0, 0, &hash_of(b""), b"").unwrap().is_some());
        assert_eq!(fs::read(root.join("empty.txt")).unwrap(), b"");

        // Read back in pieces: each of one version, the last ends it.
        let p = s.read("n/b.bin", 0, 4000).unwrap();
        assert_eq!((p.size, p.at, p.data.len(), p.hash.as_str()), (10_000, 0, 4000, hash.as_str()));
        // Changed meanwhile: the pieces after are still of the version the first was.
        fs::write(root.join("n").join("b.bin"), b"changed").unwrap();
        let q = s.read("n/b.bin", 4000, 4000).unwrap();
        let r = s.read("n/b.bin", 8000, 4000).unwrap();
        assert_eq!([p.data, q.data, r.data].concat(), data);
        // Once done, a piece from the middle needs a read from the start again.
        assert!(s.read("n/b.bin", 4000, 4000).is_err());
        assert_eq!(s.read("n/b.bin", 0, 100).unwrap().data, b"changed");
        assert!(matches!(s.read("nothing.self", 0, 10), Err(PlaceError::NotFound(_))));
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn a_removed_file_goes_to_the_trash() {
        let root = temp("trash");
        fs::create_dir_all(root.join("n")).unwrap();
        fs::write(root.join("n").join("a.self"), "first").unwrap();
        let mut s = Served::new(&root);
        s.remove("n/a.self").unwrap();
        assert!(!root.join("n").join("a.self").exists());
        assert_eq!(fs::read_to_string(root.join(".trash").join("n").join("a.self")).unwrap(), "first");
        // A second of the same name keeps the first in the trash; one already gone is fine.
        fs::write(root.join("n").join("a.self"), "second").unwrap();
        s.remove("n/a.self").unwrap();
        assert_eq!(fs::read_to_string(root.join(".trash").join("n").join("a.self")).unwrap(), "first");
        assert_eq!(fs::read_to_string(root.join(".trash").join("n").join("a.self.2")).unwrap(), "second");
        s.remove("n/a.self").unwrap();
        let _ = fs::remove_dir_all(root);
    }
}
