//! The engine, between a folder and a second folder as the place: what one side changes
//! reaches the other, what both change is merged or both kept, and nothing is lost on the way.

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use selfscribe_sync::{sync, Entry, Folder, Options, Place, PlaceError, Report, SyncError, What};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU32, Ordering};

static NEXT: AtomicU32 = AtomicU32::new(0);

/// A folder, a place and the record between them, in a temporary folder of their own.
struct World {
    root: PathBuf,
}

impl World {
    fn new() -> World {
        let root = std::env::temp_dir().join(format!(
            "selfscribe-sync-{}-{}",
            std::process::id(),
            NEXT.fetch_add(1, Ordering::SeqCst)
        ));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(root.join("here")).unwrap();
        fs::create_dir_all(root.join("there")).unwrap();
        World { root }
    }
    fn here(&self, path: &str) -> PathBuf {
        self.root.join("here").join(path)
    }
    fn there(&self, path: &str) -> PathBuf {
        self.root.join("there").join(path)
    }
    fn run(&self) -> Report {
        self.run_with(&options()).unwrap()
    }
    fn run_with(&self, opt: &Options) -> Result<Report, SyncError> {
        let mut folder = Folder::new(self.root.join("here"));
        let mut place = Folder::new(self.root.join("there"));
        sync(&mut folder, &mut place, &self.root.join("here/.selfscribe/sync/nas"), opt, &mut |_| {})
    }
}

impl Drop for World {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.root);
    }
}

/// Writes `text` at `at`, making its folders.
fn put(at: &Path, text: &str) {
    fs::create_dir_all(at.parent().unwrap()).unwrap();
    fs::write(at, text).unwrap();
    // A later write of the same length must not look like the same file.
    let later = std::time::SystemTime::now()
        + std::time::Duration::from_millis(u64::from(NEXT.fetch_add(1, Ordering::SeqCst)) * 10);
    fs::File::options().write(true).open(at).unwrap().set_modified(later).unwrap();
}

/// The options every run uses unless a test says otherwise.
fn options() -> Options {
    Options { place: "the NAS".into(), today: "2026-11-17".into(), waits: vec![], ..Options::default() }
}

fn read(at: &Path) -> String {
    fs::read_to_string(at).unwrap()
}

fn did(r: &Report) -> Vec<(String, What)> {
    r.done.iter().map(|d| (d.path.clone(), d.what)).collect()
}

#[test]
fn a_first_sync_joins_both_sides_and_a_second_does_nothing() {
    let w = World::new();
    put(&w.here("notes/a.self"), "# A\n");
    put(&w.there("b.self"), "# B\n");
    put(&w.here("same.self"), "same\n");
    put(&w.there("same.self"), "same\n");
    let r = w.run();
    assert_eq!(did(&r), vec![("b.self".into(), What::Downloaded), ("notes/a.self".into(), What::Uploaded)]);
    assert_eq!(read(&w.there("notes/a.self")), "# A\n");
    assert_eq!(read(&w.here("b.self")), "# B\n");
    let again = w.run();
    assert_eq!((again.done.len(), again.same), (0, 3));
}

#[test]
fn an_edit_on_either_side_reaches_the_other() {
    let w = World::new();
    put(&w.here("a.self"), "one\n");
    put(&w.here("b.self"), "two\n");
    w.run();
    put(&w.here("a.self"), "one, changed here\n");
    put(&w.there("b.self"), "two, changed there\n");
    assert_eq!(did(&w.run()), vec![("a.self".into(), What::Uploaded), ("b.self".into(), What::Downloaded)]);
    assert_eq!(read(&w.there("a.self")), "one, changed here\n");
    assert_eq!(read(&w.here("b.self")), "two, changed there\n");
    // Saved again with nothing changed: not sent again.
    put(&w.here("a.self"), "one, changed here\n");
    assert_eq!(w.run().done.len(), 0);
}

#[test]
fn a_removal_is_followed_but_an_edit_beats_it() {
    let w = World::new();
    for name in ["gone-here.self", "gone-there.self", "edited-here.self", "edited-there.self"] {
        put(&w.here(name), "x\n");
    }
    w.run();
    fs::remove_file(w.here("gone-here.self")).unwrap();
    fs::remove_file(w.there("gone-there.self")).unwrap();
    // Removed on one side, changed on the other: the change is kept.
    fs::remove_file(w.there("edited-here.self")).unwrap();
    put(&w.here("edited-here.self"), "kept\n");
    fs::remove_file(w.here("edited-there.self")).unwrap();
    put(&w.there("edited-there.self"), "kept too\n");
    let r = w.run();
    assert_eq!(
        did(&r),
        vec![
            ("edited-here.self".into(), What::Uploaded),
            ("edited-there.self".into(), What::Downloaded),
            ("gone-here.self".into(), What::RemovedThere),
            ("gone-there.self".into(), What::RemovedHere),
        ]
    );
    assert!(!w.there("gone-here.self").exists());
    // What a sync removes from the folder is in its trash.
    assert!(!w.here("gone-there.self").exists());
    assert_eq!(read(&w.here(".trash/gone-there.self")), "x\n");
    assert_eq!(read(&w.there("edited-here.self")), "kept\n");
    assert_eq!(read(&w.here("edited-there.self")), "kept too\n");
    assert_eq!(w.run().done.len(), 0);
}

#[test]
fn what_both_changed_is_merged_or_both_kept() {
    let w = World::new();
    put(&w.here("tasks.self"), "```data tasks\ntask, done\nWater, no\nBook, no\n```\n");
    put(&w.here("clash.self"), "a\nb\nc\n");
    w.run();
    // Two computers change different records of one table.
    put(&w.here("tasks.self"), "```data tasks\ntask, done\nWater, yes\nBook, no\n```\n");
    put(&w.there("tasks.self"), "```data tasks\ntask, done\nWater, no\nBook, no\nRenew, no\n```\n");
    // And the same line of another file.
    put(&w.here("clash.self"), "a\nmine\nc\n");
    put(&w.there("clash.self"), "a\ntheirs\nc\n");
    let r = w.run();
    assert_eq!(did(&r), vec![("clash.self".into(), What::Conflict), ("tasks.self".into(), What::Merged)]);
    let merged = "```data tasks\ntask, done\nWater, yes\nBook, no\nRenew, no\n```\n";
    assert_eq!(
        (read(&w.here("tasks.self")), read(&w.there("tasks.self"))),
        (merged.to_string(), merged.to_string())
    );
    // The folder keeps its own; the other version is beside it; the place has both.
    let copy = "clash (from the NAS 2026-11-17).self";
    assert_eq!(r.done[0].note, format!("the other version is kept as {copy}"));
    for side in [w.here(""), w.there("")] {
        assert_eq!(read(&side.join("clash.self")), "a\nmine\nc\n");
        assert_eq!(read(&side.join(copy)), "a\ntheirs\nc\n");
    }
    assert_eq!(w.run().done.len(), 0);
}

#[test]
fn two_new_files_of_one_name_are_both_kept() {
    let w = World::new();
    put(&w.here("plan.self"), "mine\n");
    put(&w.there("plan.self"), "theirs\n");
    assert_eq!(did(&w.run()), vec![("plan.self".into(), What::Conflict)]);
    assert_eq!(read(&w.here("plan.self")), "mine\n");
    assert_eq!(read(&w.here("plan (from the NAS 2026-11-17).self")), "theirs\n");
}

#[test]
fn an_emptied_side_is_not_copied_over() {
    let w = World::new();
    for k in 0..14 {
        put(&w.here(&format!("n{k}.self")), "x\n");
    }
    w.run();
    // The place comes back empty (a disk not mounted, a bucket wiped).
    fs::remove_dir_all(w.there("")).unwrap();
    fs::create_dir_all(w.there("")).unwrap();
    assert_eq!(w.run_with(&options()), Err(SyncError::ManyRemovals(14)));
    assert!(w.here("n0.self").exists());
    // Said to go ahead, it does, and the files are in the trash, not gone.
    let r = w.run_with(&Options { allow_many_removals: true, ..options() }).unwrap();
    assert_eq!(r.count(What::RemovedHere), 14);
    assert!(w.here(".trash/n0.self").exists());
}

#[test]
fn a_dry_run_says_what_it_would_do_and_does_none_of_it() {
    let w = World::new();
    put(&w.here("a.self"), "a\n");
    put(&w.there("b.self"), "b\n");
    let r = w.run_with(&Options { dry_run: true, ..options() }).unwrap();
    assert!(r.planned);
    assert_eq!(did(&r), vec![("a.self".into(), What::Uploaded), ("b.self".into(), What::Downloaded)]);
    assert!(!w.there("a.self").exists() && !w.here("b.self").exists());
    assert!(!w.here(".selfscribe").exists());
}

#[test]
fn its_own_state_the_trash_and_unsafe_paths_stay_out() {
    let w = World::new();
    put(&w.here("a.self"), "a\n");
    put(&w.here(".git/HEAD"), "ref\n");
    put(&w.here("~$a.docx"), "lock\n");
    w.run();
    let there: Vec<String> = Folder::new(w.there("")).list().unwrap().into_iter().map(|e| e.path).collect();
    assert_eq!(there, vec!["a.self".to_string()]);
}

/// A place that cannot be reached for its first few requests, and one that hands out a path
/// leading out of the folder.
struct Shaky {
    inner: Folder,
    fails: u32,
    asked: u32,
    stray: bool,
}

impl Shaky {
    fn trip(&mut self) -> Result<(), PlaceError> {
        self.asked += 1;
        if self.fails > 0 {
            self.fails -= 1;
            return Err(PlaceError::Offline("no route".into()));
        }
        Ok(())
    }
}

impl Place for Shaky {
    fn list(&mut self) -> Result<Vec<Entry>, PlaceError> {
        self.trip()?;
        let mut all = self.inner.list()?;
        if self.stray {
            all.push(Entry { path: "../outside.self".into(), size: 1, tag: "x".into() });
            all.push(Entry { path: ".selfscribe/sync/nas/manifest.json".into(), size: 1, tag: "x".into() });
        }
        Ok(all)
    }
    fn read(&mut self, path: &str) -> Result<Vec<u8>, PlaceError> {
        self.trip()?;
        self.inner.read(path)
    }
    fn write(&mut self, path: &str, data: &[u8]) -> Result<Entry, PlaceError> {
        self.trip()?;
        self.inner.write(path, data)
    }
    fn remove(&mut self, path: &str) -> Result<(), PlaceError> {
        self.trip()?;
        self.inner.remove(path)
    }
}

#[test]
fn a_place_that_drops_out_is_asked_again_and_one_file_failing_does_not_stop_the_rest() {
    let w = World::new();
    put(&w.here("a.self"), "a\n");
    put(&w.here("b.self"), "b\n");
    let state = w.root.join("here/.selfscribe/sync/nas");
    let mut folder = Folder::new(w.root.join("here"));
    // Two failures, then it answers: with two more tries allowed, everything goes through.
    let mut place = Shaky { inner: Folder::new(w.root.join("there")), fails: 2, asked: 0, stray: false };
    let r = sync(&mut folder, &mut place, &state, &Options { waits: vec![1, 1], ..options() }, &mut |_| {})
        .unwrap();
    assert_eq!(r.count(What::Uploaded), 2);
    // With no further tries, the first file fails, the second is still sent, and the next
    // run sends the first.
    put(&w.here("c.self"), "c\n");
    put(&w.here("d.self"), "d\n");
    let mut place = Shaky { inner: Folder::new(w.root.join("there")), fails: 0, asked: 0, stray: false };
    place.fails = 0;
    let listed = sync(
        &mut folder,
        &mut Shaky { inner: Folder::new(w.root.join("there")), fails: 1, asked: 0, stray: false },
        &state,
        &options(),
        &mut |_| {},
    );
    assert_eq!(listed, Err(SyncError::Place(PlaceError::Offline("no route".into()))));
    let r = sync(&mut folder, &mut place, &state, &options(), &mut |_| {}).unwrap();
    assert_eq!(did(&r), vec![("c.self".into(), What::Uploaded), ("d.self".into(), What::Uploaded)]);
}

#[test]
fn a_place_is_not_followed_out_of_the_folder() {
    let w = World::new();
    put(&w.there("ok.self"), "ok\n");
    let mut folder = Folder::new(w.root.join("here"));
    let mut place = Shaky { inner: Folder::new(w.root.join("there")), fails: 0, asked: 0, stray: true };
    let r = sync(&mut folder, &mut place, &w.root.join("here/.selfscribe/sync/nas"), &options(), &mut |_| {})
        .unwrap();
    assert_eq!(did(&r), vec![("ok.self".into(), What::Downloaded)]);
    assert!(!w.root.join("outside.self").exists());
}
