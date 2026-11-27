//! The engine (D181): a folder and a place brought into step. It remembers what both held
//! when they last agreed (the manifest), so it can tell an edit from a deletion and merge
//! what two computers each changed. Every run starts from what is there now: a run that
//! stops halfway is finished by the next one.

use crate::merge::merge3;
use crate::place::{ignored, safe_path, Entry, Finished, Folder, Place, PlaceError};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet};
use std::fmt;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;

/// What a file was on both sides when they last agreed.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Known {
    /// SHA-256 of the content, in hex.
    pub hash: String,
    /// The folder's tag for it then (size and time).
    pub local: String,
    /// The place's tag for it then.
    pub remote: String,
}

/// What the folder and one place last agreed on, kept in the folder's `.selfscribe/sync`.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Manifest {
    pub version: u32,
    pub files: BTreeMap<String, Known>,
}

/// How a run goes.
#[derive(Clone, Debug)]
pub struct Options {
    /// Says what would be done and does none of it.
    pub dry_run: bool,
    /// Without it, a run that would remove more than ten files and more than half of what
    /// is known stops before removing any: an emptied folder or place is not copied over.
    pub allow_many_removals: bool,
    /// The place's name, for the copy kept when two versions cannot be merged.
    pub place: String,
    /// Today as `YYYY-MM-DD`, for the same.
    pub today: String,
    /// How long to wait before each further try of a request the place could not take, in
    /// milliseconds.
    pub waits: Vec<u64>,
}

impl Default for Options {
    fn default() -> Options {
        Options {
            dry_run: false,
            allow_many_removals: false,
            place: "the other place".into(),
            today: String::new(),
            waits: vec![300, 1500, 4000],
        }
    }
}

/// What was done to one file.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum What {
    /// Sent to the place.
    Uploaded,
    /// Brought into the folder.
    Downloaded,
    /// Both sides had changed it; their changes were put together.
    Merged,
    /// Both sides had changed the same lines: the folder keeps its own and the other
    /// version beside it, and the place gets both.
    Conflict,
    /// Removed from the place, because it was removed from the folder.
    RemovedThere,
    /// Moved to the folder's trash, because it was removed from the place.
    RemovedHere,
    /// It could not be done; the note says why. The next run tries again.
    Failed,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Done {
    pub path: String,
    pub what: What,
    pub note: String,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize)]
pub struct Report {
    pub done: Vec<Done>,
    /// Files the same on both sides.
    pub same: usize,
    /// True for a dry run: `done` is what would be done.
    pub planned: bool,
}

impl Report {
    pub fn count(&self, what: What) -> usize {
        self.done.iter().filter(|d| d.what == what).count()
    }
}

/// Why a run did not start or could not go on.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum SyncError {
    /// The place or the folder could not be listed, or the place does not know us.
    Place(PlaceError),
    /// The run would remove this many files: more than half of what is known.
    ManyRemovals(usize),
    /// The folder's own record of the last sync could not be read or written.
    State(String),
}

impl fmt::Display for SyncError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            SyncError::Place(e) => write!(f, "{e}"),
            SyncError::ManyRemovals(n) => {
                write!(f, "this would remove {n} files, more than half of them: nothing was removed")
            }
            SyncError::State(m) => write!(f, "the record of the last sync: {m}"),
        }
    }
}

pub fn hash_of(data: &[u8]) -> String {
    let digest = Sha256::digest(data);
    digest.iter().fold(String::with_capacity(64), |mut s, b| {
        use fmt::Write as _;
        let _ = write!(s, "{b:02x}");
        s
    })
}

/// Text short enough to merge and to keep a copy of.
fn mergeable(data: &[u8]) -> Option<&str> {
    if data.len() > 2_000_000 {
        return None;
    }
    std::str::from_utf8(data).ok()
}

/// The record of the last sync and the versions both sides had then.
struct State {
    dir: PathBuf,
    manifest: Manifest,
}

impl State {
    fn load(dir: &Path) -> Result<State, SyncError> {
        let file = dir.join("manifest.json");
        let manifest = match fs::read_to_string(&file) {
            Ok(text) => serde_json::from_str(&text).map_err(|e| {
                SyncError::State(format!("{} does not read ({e}); remove it to start again", file.display()))
            })?,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
                Manifest { version: 1, files: BTreeMap::new() }
            }
            Err(e) => return Err(SyncError::State(format!("{}: {e}", file.display()))),
        };
        Ok(State { dir: dir.to_path_buf(), manifest })
    }

    fn save(&self) -> Result<(), SyncError> {
        let text = serde_json::to_string(&self.manifest).map_err(|e| SyncError::State(e.to_string()))?;
        fs::create_dir_all(&self.dir)
            .map_err(|e| SyncError::State(format!("{}: {e}", self.dir.display())))?;
        let part = self.dir.join("manifest.json.part");
        fs::write(&part, text)
            .and_then(|()| fs::rename(&part, self.dir.join("manifest.json")))
            .map_err(|e| SyncError::State(format!("{}: {e}", self.dir.display())))
    }

    fn base(&self, hash: &str) -> Option<String> {
        fs::read_to_string(self.dir.join("base").join(hash)).ok()
    }

    /// Both sides now hold `data` at `path`.
    fn agree(&mut self, path: &str, data: &[u8], local: &str, remote: &str) {
        let hash = hash_of(data);
        if mergeable(data).is_some() {
            let dir = self.dir.join("base");
            // A copy that cannot be kept only means a later change of both sides is not merged.
            if fs::create_dir_all(&dir).is_ok() {
                let _ = fs::write(dir.join(&hash), data);
            }
        }
        self.manifest
            .files
            .insert(path.to_string(), Known { hash, local: local.to_string(), remote: remote.to_string() });
    }

    /// Drops the kept versions no file is known by any more.
    fn prune(&self) {
        let used: BTreeSet<&str> = self.manifest.files.values().map(|k| k.hash.as_str()).collect();
        let Ok(read) = fs::read_dir(self.dir.join("base")) else { return };
        for item in read.flatten() {
            if !used.contains(item.file_name().to_string_lossy().as_ref()) {
                let _ = fs::remove_file(item.path());
            }
        }
    }
}

/// What to do about one path, as far as the listings alone can say.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Todo {
    Upload,
    Download,
    /// Only the folder's stamp changed, or its content did: read it to know.
    UploadIfChanged,
    /// Both sides have something the other has not seen.
    Both,
    RemoveThere,
    /// Removed there; here it is as it was, or was edited (then it goes up again).
    RemoveHere,
    Forget,
    Same,
}

fn todo(local: Option<&Entry>, remote: Option<&Entry>, known: Option<&Known>) -> Todo {
    let Some(k) = known else {
        return match (local, remote) {
            (Some(_), Some(_)) => Todo::Both,
            (Some(_), None) => Todo::Upload,
            (None, Some(_)) => Todo::Download,
            (None, None) => Todo::Same,
        };
    };
    let here = local.map(|l| l.tag == k.local);
    let there = remote.map(|r| r.tag == k.remote);
    match (here, there) {
        (None, None) => Todo::Forget,
        (None, Some(true)) => Todo::RemoveThere,
        // Changed there since it was removed here: the change is kept.
        (None, Some(false)) => Todo::Download,
        (Some(_), None) => Todo::RemoveHere,
        (Some(true), Some(true)) => Todo::Same,
        (Some(true), Some(false)) => Todo::Download,
        (Some(false), Some(true)) => Todo::UploadIfChanged,
        (Some(false), Some(false)) => Todo::Both,
    }
}

/// The name a version that could not be merged is kept under, beside the file.
fn conflict_name(path: &str, opt: &Options) -> String {
    let (dir, name) = path.rsplit_once('/').map_or(("", path), |(d, n)| (d, n));
    let (stem, ext) = match name.rsplit_once('.') {
        Some((s, e)) if !s.is_empty() => (s, format!(".{e}")),
        _ => (name, String::new()),
    };
    let place: String = opt
        .place
        .chars()
        .filter(|c| !matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|') && !c.is_control())
        .collect();
    let copy = format!("{stem} (from {} {}){ext}", place.trim(), opt.today).replace("  ", " ");
    if dir.is_empty() {
        copy
    } else {
        format!("{dir}/{copy}")
    }
}

/// Asks the place again when it could not be reached, after each of `waits`.
fn again<T>(waits: &[u64], mut ask: impl FnMut() -> Result<T, PlaceError>) -> Result<T, PlaceError> {
    let mut result = ask();
    for wait in waits {
        match &result {
            Err(e) if e.passing() => {
                std::thread::sleep(Duration::from_millis(*wait));
                result = ask();
            }
            _ => break,
        }
    }
    result
}

/// What a run says when the place took other changes twice while it ran (D252).
pub const MOVED_TWICE: &str = "The repository's branch moved on twice while this sync ran: someone else is sending changes to it right now. Nothing was lost; sync again in a moment.";

/// Brings `folder` and `place` into step. `state` is where the record of their last sync is
/// kept (a folder of its own per place); `tell` hears of each file as it is done.
///
/// A place that gathers its changes (`Place::gathers`, a git repository) sends them when the
/// engine is done (`Place::finish`). Until that has gone through, the record of the last
/// sync stays as it was before the run. When the place took someone else's changes
/// meanwhile, the run goes again once, from that record and what the place holds now: what
/// the folder was given on the first go is found the same on both sides, and what it sent
/// is sent again.
pub fn sync(
    folder: &mut Folder,
    place: &mut dyn Place,
    state: &Path,
    opt: &Options,
    tell: &mut dyn FnMut(&Done),
) -> Result<Report, SyncError> {
    let mut st = State::load(state)?;
    let gathers = place.gathers();
    let before = st.manifest.clone();
    let first = pass(folder, place, &mut st, opt, tell, !gathers)?;
    if opt.dry_run {
        return Ok(first);
    }
    // What happens when the place will not take what was sent: the record goes back.
    let undo = |st: &mut State, e: SyncError| -> Result<Report, SyncError> {
        if gathers {
            st.manifest.clone_from(&before);
            st.save()?;
        }
        Err(e)
    };
    let report = match place.finish() {
        Ok(Finished::Done) => first,
        Ok(Finished::Moved) => {
            st.manifest.clone_from(&before);
            let second = match pass(folder, place, &mut st, opt, tell, !gathers) {
                Ok(r) => r,
                Err(e) => return undo(&mut st, e),
            };
            match place.finish() {
                Ok(Finished::Done) => joined(first, second),
                Ok(Finished::Moved) => {
                    return undo(&mut st, SyncError::Place(PlaceError::Other(MOVED_TWICE.into())))
                }
                Err(e) => return undo(&mut st, SyncError::Place(e)),
            }
        }
        Err(e) => return undo(&mut st, SyncError::Place(e)),
    };
    st.save()?;
    st.prune();
    Ok(report)
}

/// One report of a run that went twice: what the first go did in the folder (it stays), and
/// all the second did.
fn joined(first: Report, second: Report) -> Report {
    let here: Vec<Done> = first
        .done
        .into_iter()
        .filter(|d| {
            matches!(d.what, What::Downloaded | What::RemovedHere | What::Merged | What::Conflict)
                && !second.done.iter().any(|s| s.path == d.path)
        })
        .collect();
    let same = second.same.saturating_sub(here.len());
    let mut done = here;
    done.extend(second.done);
    Report { done, same, planned: false }
}

/// One go over every file. `saves`: the record is written as the run goes, so a run that is
/// cut short keeps what it did (not for a place that gathers).
fn pass(
    folder: &mut Folder,
    place: &mut dyn Place,
    st: &mut State,
    opt: &Options,
    tell: &mut dyn FnMut(&Done),
    saves: bool,
) -> Result<Report, SyncError> {
    let local: BTreeMap<String, Entry> =
        folder.list().map_err(SyncError::Place)?.into_iter().map(|e| (e.path.clone(), e)).collect();
    // A place is not followed outside the folder, nor into what is never synced.
    let remote: BTreeMap<String, Entry> = again(&opt.waits, || place.list())
        .map_err(SyncError::Place)?
        .into_iter()
        .filter(|e| safe_path(&e.path) && !ignored(&e.path))
        .map(|e| (e.path.clone(), e))
        .collect();
    let paths: BTreeSet<&String> =
        local.keys().chain(remote.keys()).chain(st.manifest.files.keys()).collect();
    let plan: Vec<(String, Todo)> = paths
        .into_iter()
        .map(|p| (p.clone(), todo(local.get(p), remote.get(p), st.manifest.files.get(p))))
        .collect();

    let removals = plan
        .iter()
        .filter(|(p, t)| {
            *t == Todo::RemoveThere
                || (*t == Todo::RemoveHere
                    && local.get(p).zip(st.manifest.files.get(p)).is_some_and(|(l, k)| l.tag == k.local))
        })
        .count();
    if !opt.allow_many_removals && removals > 10 && removals * 2 > st.manifest.files.len() {
        return Err(SyncError::ManyRemovals(removals));
    }

    let mut report = Report { planned: opt.dry_run, ..Report::default() };
    if opt.dry_run {
        for (path, t) in plan {
            let what = match t {
                Todo::Upload | Todo::UploadIfChanged => What::Uploaded,
                Todo::Download => What::Downloaded,
                Todo::Both => What::Merged,
                Todo::RemoveThere => What::RemovedThere,
                Todo::RemoveHere => What::RemovedHere,
                Todo::Forget => continue,
                Todo::Same => {
                    report.same += 1;
                    continue;
                }
            };
            report.done.push(Done { path, what, note: String::new() });
        }
        return Ok(report);
    }

    let mut since_save = 0;
    for (path, t) in plan {
        if t == Todo::Same {
            report.same += 1;
            continue;
        }
        let result = one(folder, place, st, opt, &path, t, local.get(&path), remote.get(&path));
        let done = match result {
            Ok(None) => {
                report.same += 1;
                continue;
            }
            Ok(Some((what, note))) => Done { path, what, note },
            // The place does not know us: no other file will do better.
            Err(PlaceError::Auth(m)) => {
                if saves {
                    let _ = st.save();
                }
                return Err(SyncError::Place(PlaceError::Auth(m)));
            }
            Err(e) => Done { path, what: What::Failed, note: e.to_string() },
        };
        tell(&done);
        report.done.push(done);
        since_save += 1;
        // A long run that is cut short keeps what it did.
        if saves && since_save >= 25 {
            st.save()?;
            since_save = 0;
        }
    }
    Ok(report)
}

/// One file. `Ok(None)`: both sides turned out to hold the same.
#[allow(clippy::too_many_arguments)]
fn one(
    folder: &mut Folder,
    place: &mut dyn Place,
    st: &mut State,
    opt: &Options,
    path: &str,
    t: Todo,
    local: Option<&Entry>,
    remote: Option<&Entry>,
) -> Result<Option<(What, String)>, PlaceError> {
    let waits = opt.waits.as_slice();
    // The folder's tag for the file as it is right now.
    let stamp = |folder: &Folder| -> Result<String, PlaceError> {
        Ok(folder.stat(path)?.map(|e| e.tag).unwrap_or_default())
    };
    match t {
        Todo::Same => Ok(None),
        Todo::Forget => {
            st.manifest.files.remove(path);
            Ok(None)
        }
        Todo::Upload => {
            let data = folder.read(path)?;
            let there = again(waits, || place.write(path, &data))?;
            st.agree(path, &data, &stamp(folder)?, &there.tag);
            Ok(Some((What::Uploaded, String::new())))
        }
        Todo::UploadIfChanged => {
            let data = folder.read(path)?;
            if st.manifest.files.get(path).is_some_and(|k| k.hash == hash_of(&data)) {
                // Saved again with the same content: only its time changed.
                if let (Some(k), Some(l)) = (st.manifest.files.get_mut(path), local) {
                    k.local.clone_from(&l.tag);
                }
                return Ok(None);
            }
            let there = again(waits, || place.write(path, &data))?;
            st.agree(path, &data, &stamp(folder)?, &there.tag);
            Ok(Some((What::Uploaded, String::new())))
        }
        Todo::Download => {
            let data = again(waits, || place.read(path))?;
            let here = folder.write(path, &data)?;
            st.agree(path, &data, &here.tag, remote.map_or("", |r| r.tag.as_str()));
            Ok(Some((What::Downloaded, String::new())))
        }
        Todo::RemoveThere => {
            again(waits, || place.remove(path))?;
            st.manifest.files.remove(path);
            Ok(Some((What::RemovedThere, String::new())))
        }
        Todo::RemoveHere => {
            // Edited here since: the edit is kept, and goes up.
            let data = folder.read(path)?;
            if st.manifest.files.get(path).is_some_and(|k| k.hash != hash_of(&data)) {
                let there = again(waits, || place.write(path, &data))?;
                st.agree(path, &data, &stamp(folder)?, &there.tag);
                return Ok(Some((What::Uploaded, "removed there, but changed here since".into())));
            }
            folder.trash(path)?;
            st.manifest.files.remove(path);
            Ok(Some((What::RemovedHere, String::new())))
        }
        Todo::Both => {
            let mine = folder.read(path)?;
            let theirs = again(waits, || place.read(path))?;
            let there = remote.map_or("", |r| r.tag.as_str());
            if mine == theirs {
                st.agree(path, &mine, local.map_or("", |l| l.tag.as_str()), there);
                return Ok(None);
            }
            let known = st.manifest.files.get(path).cloned();
            // Only one side really changed: a stamp differs, the content does not.
            if let Some(k) = &known {
                if k.hash == hash_of(&mine) {
                    let here = folder.write(path, &theirs)?;
                    st.agree(path, &theirs, &here.tag, there);
                    return Ok(Some((What::Downloaded, String::new())));
                }
                if k.hash == hash_of(&theirs) {
                    let up = again(waits, || place.write(path, &mine))?;
                    st.agree(path, &mine, &stamp(folder)?, &up.tag);
                    return Ok(Some((What::Uploaded, String::new())));
                }
            }
            let merged = known
                .as_ref()
                .and_then(|k| st.base(&k.hash))
                .and_then(|base| merge3(&base, mergeable(&mine)?, mergeable(&theirs)?));
            if let Some(text) = merged {
                let here = folder.write(path, text.as_bytes())?;
                let up = again(waits, || place.write(path, text.as_bytes()))?;
                st.agree(path, text.as_bytes(), &here.tag, &up.tag);
                return Ok(Some((What::Merged, String::new())));
            }
            // No merge: the folder keeps its own, the other version is kept beside it, and
            // the place gets both. Nothing either side wrote is lost.
            let copy = conflict_name(path, opt);
            let kept = folder.write(&copy, &theirs)?;
            let copy_up = again(waits, || place.write(&copy, &theirs))?;
            st.agree(&copy, &theirs, &kept.tag, &copy_up.tag);
            let up = again(waits, || place.write(path, &mine))?;
            st.agree(path, &mine, &stamp(folder)?, &up.tag);
            Ok(Some((What::Conflict, format!("the other version is kept as {copy}"))))
        }
    }
}
