//! A sealed place: the folder syncs as with any other, and the place holds nothing it can read.

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use selfscribe_sync::sealed::Sealed;
use selfscribe_sync::{sync, Folder, Options, Place, PlaceError, What};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU32, Ordering};

static NEXT: AtomicU32 = AtomicU32::new(0);

fn temp() -> PathBuf {
    let root = std::env::temp_dir().join(format!(
        "selfscribe-sync-sealed-{}-{}",
        std::process::id(),
        NEXT.fetch_add(1, Ordering::SeqCst)
    ));
    let _ = fs::remove_dir_all(&root);
    fs::create_dir_all(&root).unwrap();
    root
}

fn put(at: &Path, text: &str) {
    fs::create_dir_all(at.parent().unwrap()).unwrap();
    fs::write(at, text).unwrap();
}

/// A few rounds: the tests are about the seal, not about how long a guess takes.
fn open(there: &Path, passphrase: &str) -> Result<Sealed, PlaceError> {
    Sealed::open(Box::new(Folder::new(there)), passphrase, 50)
}

fn run(here: &Path, place: &mut dyn Place, id: &str) -> selfscribe_sync::Report {
    let opt = Options {
        place: "the vault".into(),
        today: "2026-11-17".into(),
        waits: vec![],
        ..Options::default()
    };
    sync(&mut Folder::new(here), place, &here.join(".selfscribe/sync").join(id), &opt, &mut |_| {}).unwrap()
}

#[test]
fn the_place_holds_nothing_it_can_read_and_another_computer_reads_it_all() {
    let root = temp();
    let (here, there, other) = (root.join("here"), root.join("there"), root.join("other"));
    put(&here.join("clients/Harbour Co.self"), "# Harbour Co\nRate 80, secret terms\n");
    put(&here.join("plan.self"), "# The plan\n");
    let mut vault = open(&there, "correct horse").unwrap();
    assert_eq!(run(&here, &mut vault, "vault").count(What::Uploaded), 2);

    // Everything the place holds, names and contents, as bytes.
    let mut seen = Vec::new();
    for entry in Folder::new(&there).list().unwrap() {
        seen.extend_from_slice(entry.path.as_bytes());
        seen.push(b'\n');
        seen.extend_from_slice(&fs::read(there.join(&entry.path)).unwrap());
    }
    let seen = String::from_utf8_lossy(&seen).into_owned();
    for word in ["Harbour", "clients", "plan", "secret terms", "Rate 80", ".self"] {
        assert!(!seen.contains(word), "the place shows {word}");
    }
    // Three files: the two documents and the seal.
    assert_eq!(Folder::new(&there).list().unwrap().len(), 3);

    // Another computer, the same passphrase: the same folder.
    let mut again = open(&there, "correct horse").unwrap();
    assert_eq!(run(&other, &mut again, "vault").count(What::Downloaded), 2);
    assert_eq!(
        fs::read_to_string(other.join("clients/Harbour Co.self")).unwrap(),
        "# Harbour Co\nRate 80, secret terms\n"
    );
    // An edit there reaches here, and a second run has nothing to do.
    put(&other.join("plan.self"), "# The plan, changed\n");
    assert_eq!(run(&other, &mut again, "vault").count(What::Uploaded), 1);
    assert_eq!(run(&here, &mut vault, "vault").count(What::Downloaded), 1);
    assert_eq!(fs::read_to_string(here.join("plan.self")).unwrap(), "# The plan, changed\n");
    assert_eq!(run(&here, &mut vault, "vault").done.len(), 0);
    let _ = fs::remove_dir_all(root);
}

#[test]
fn a_wrong_passphrase_opens_nothing_and_a_changed_file_is_not_read() {
    let root = temp();
    let (here, there) = (root.join("here"), root.join("there"));
    put(&here.join("a.self"), "the text\n");
    let mut vault = open(&there, "right").unwrap();
    run(&here, &mut vault, "vault");
    assert!(matches!(open(&there, "wrong"), Err(PlaceError::Auth(_))));
    assert!(matches!(open(&there, ""), Err(PlaceError::Auth(_))));

    // Someone with the place in their hands flips one byte of the file.
    let sealed =
        Folder::new(&there).list().unwrap().into_iter().find(|e| e.path != "selfscribe-seal.json").unwrap();
    let at = there.join(&sealed.path);
    let mut bytes = fs::read(&at).unwrap();
    let middle = bytes.len() / 2;
    bytes[middle] ^= 1;
    fs::write(&at, bytes).unwrap();
    match vault.read("a.self") {
        Err(PlaceError::Other(m)) => assert!(m.contains("was changed in the place"), "{m}"),
        other => panic!("{other:?}"),
    }
    // A file put there that is not one of ours is not listed, so never brought down.
    put(&there.join("zz/planted.self"), "hello\n");
    assert!(vault.list().unwrap().iter().all(|e| e.path == "a.self"));
    let _ = fs::remove_dir_all(root);
}

#[test]
fn a_place_with_files_in_the_open_is_not_sealed_over() {
    let root = temp();
    put(&root.join("there/already.self"), "in the open\n");
    match open(&root.join("there"), "pass") {
        Err(PlaceError::Other(m)) => assert!(m.contains("not sealed"), "{m}"),
        other => panic!("{:?}", other.map(|_| ())),
    }
    let _ = fs::remove_dir_all(root);
}
