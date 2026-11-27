//! A place on another device (D271), reached through whoever carries the questions: the app's
//! window, which speaks to the other device on the local network or through a relay. The
//! engine's four verbs become questions put on a desk; the carrier takes each, asks the other
//! device, and puts the answer back. A question that is not answered in time is the place being
//! out of reach, as a server that does not answer is.
//!
//! The engine is unchanged: it sees one more kind of place.

use crate::place::{Entry, Place, PlaceError};
use std::collections::{HashMap, VecDeque};
use std::sync::{Arc, Condvar, Mutex, MutexGuard, PoisonError};
use std::time::{Duration, Instant};

/// What the engine asks of the other device.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Op {
    List,
    Read { path: String },
    Write { path: String, data: Vec<u8> },
    Remove { path: String },
}

/// A question waiting for the carrier: its number, and what it asks.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Question {
    pub n: u64,
    pub op: Op,
}

/// The carrier's answer to a question.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Reply {
    Listed(Vec<Entry>),
    Read(Vec<u8>),
    Wrote(Entry),
    Removed,
    Failed(PlaceError),
}

/// What `Desk::next` found.
#[derive(Debug, PartialEq, Eq)]
pub enum Taken {
    Question(Question),
    /// Nothing was asked in the time given.
    Nothing,
    /// The run is over: no more questions come.
    Closed,
}

#[derive(Default)]
struct Inner {
    asked: VecDeque<Question>,
    replies: HashMap<u64, Reply>,
    next: u64,
    closed: bool,
    /// When the carrier was last heard: it took a question, answered, or said it is still at it.
    heard: Option<Instant>,
}

/// Where the engine's questions wait for the carrier, and its answers for the engine. One per
/// run; shared by the place (the engine's side) and the carrier.
#[derive(Clone, Default)]
pub struct Desk {
    shared: Arc<(Mutex<Inner>, Condvar)>,
}

impl Desk {
    pub fn new() -> Desk {
        Desk::default()
    }

    fn lock(&self) -> MutexGuard<'_, Inner> {
        self.shared.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// The place the engine syncs with. A question waits for an answer as long as the carrier
    /// was heard within `patience`.
    pub fn place(&self, patience: Duration) -> Bridge {
        self.lock().heard = Some(Instant::now());
        Bridge { desk: self.clone(), patience }
    }

    /// The next question, waiting up to `wait` for one.
    pub fn next(&self, wait: Duration) -> Taken {
        let until = Instant::now() + wait;
        let mut inner = self.lock();
        loop {
            inner.heard = Some(Instant::now());
            if let Some(q) = inner.asked.pop_front() {
                return Taken::Question(q);
            }
            if inner.closed {
                return Taken::Closed;
            }
            let left = until.saturating_duration_since(Instant::now());
            if left.is_zero() {
                return Taken::Nothing;
            }
            inner = self.shared.1.wait_timeout(inner, left).unwrap_or_else(PoisonError::into_inner).0;
        }
    }

    /// The answer to question `n`. False when nothing waits for it (it was given up on).
    pub fn reply(&self, n: u64, reply: Reply) -> bool {
        let mut inner = self.lock();
        inner.heard = Some(Instant::now());
        if inner.closed || n == 0 || n > inner.next {
            return false;
        }
        inner.replies.insert(n, reply);
        drop(inner);
        self.shared.1.notify_all();
        true
    }

    /// The carrier is still at it (a big file goes in many pieces): the engine waits on.
    pub fn alive(&self) {
        self.lock().heard = Some(Instant::now());
        self.shared.1.notify_all();
    }

    /// No more questions: the carrier hears `Closed`, and a question still waiting fails.
    pub fn close(&self) {
        self.lock().closed = true;
        self.shared.1.notify_all();
    }

    pub fn is_closed(&self) -> bool {
        self.lock().closed
    }

    fn ask(&self, op: Op, patience: Duration) -> Result<Reply, PlaceError> {
        let mut inner = self.lock();
        if inner.closed {
            return Err(PlaceError::Offline("the sync was stopped".into()));
        }
        inner.next += 1;
        let n = inner.next;
        inner.asked.push_back(Question { n, op });
        drop(inner);
        self.shared.1.notify_all();
        let mut inner = self.lock();
        loop {
            if let Some(reply) = inner.replies.remove(&n) {
                return Ok(reply);
            }
            if inner.closed {
                return Err(PlaceError::Offline("the sync was stopped".into()));
            }
            let heard = inner.heard.unwrap_or_else(Instant::now);
            let left = (heard + patience).saturating_duration_since(Instant::now());
            if left.is_zero() {
                // Given up on: a late answer is let go, and the question is not taken after all.
                inner.asked.retain(|q| q.n != n);
                return Err(PlaceError::Offline("the other device did not answer in time".into()));
            }
            inner = self.shared.1.wait_timeout(inner, left).unwrap_or_else(PoisonError::into_inner).0;
        }
    }
}

/// The other device as a place.
pub struct Bridge {
    desk: Desk,
    patience: Duration,
}

fn unexpected(what: &str) -> PlaceError {
    PlaceError::Other(format!("the other device gave an answer that is not one to {what}"))
}

impl Place for Bridge {
    fn list(&mut self) -> Result<Vec<Entry>, PlaceError> {
        match self.desk.ask(Op::List, self.patience)? {
            Reply::Listed(entries) => Ok(entries),
            Reply::Failed(e) => Err(e),
            _ => Err(unexpected("a listing")),
        }
    }

    fn read(&mut self, path: &str) -> Result<Vec<u8>, PlaceError> {
        match self.desk.ask(Op::Read { path: path.to_string() }, self.patience)? {
            Reply::Read(data) => Ok(data),
            Reply::Failed(e) => Err(e),
            _ => Err(unexpected("a read")),
        }
    }

    fn write(&mut self, path: &str, data: &[u8]) -> Result<Entry, PlaceError> {
        match self.desk.ask(Op::Write { path: path.to_string(), data: data.to_vec() }, self.patience)? {
            Reply::Wrote(entry) => Ok(entry),
            Reply::Failed(e) => Err(e),
            _ => Err(unexpected("a write")),
        }
    }

    fn remove(&mut self, path: &str) -> Result<(), PlaceError> {
        match self.desk.ask(Op::Remove { path: path.to_string() }, self.patience)? {
            Reply::Removed => Ok(()),
            Reply::Failed(e) => Err(e),
            _ => Err(unexpected("a removal")),
        }
    }
}

impl Drop for Bridge {
    /// The engine is done with it, however the run ended: the carrier stops.
    fn drop(&mut self) {
        self.desk.close();
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]
mod tests {
    use super::*;
    use crate::place::Folder;
    use crate::run::{sync, Options, What};
    use crate::serve::Served;
    use std::fs;
    use std::path::PathBuf;

    fn temp(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("selfscribe-bridge-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    /// A carrier on a thread: each question answered from `there`, as the other device's window
    /// does through `Served`, in pieces of `piece` bytes.
    fn carry(desk: Desk, there: PathBuf, piece: usize) -> std::thread::JoinHandle<usize> {
        std::thread::spawn(move || {
            let mut served = Served::new(&there);
            let mut asked = 0;
            loop {
                match desk.next(Duration::from_secs(5)) {
                    Taken::Closed => return asked,
                    Taken::Nothing => {}
                    Taken::Question(q) => {
                        asked += 1;
                        let reply = match q.op {
                            Op::List => served.list().map_or_else(Reply::Failed, Reply::Listed),
                            Op::Read { path } => {
                                let mut all = Vec::new();
                                loop {
                                    match served.read(&path, all.len() as u64, piece) {
                                        Ok(p) => {
                                            all.extend_from_slice(&p.data);
                                            if all.len() as u64 >= p.size {
                                                assert_eq!(crate::run::hash_of(&all), p.hash);
                                                break Reply::Read(all);
                                            }
                                        }
                                        Err(e) => break Reply::Failed(e),
                                    }
                                }
                            }
                            Op::Write { path, data } => {
                                let hash = crate::run::hash_of(&data);
                                let mut at = 0;
                                loop {
                                    let end = (at + piece).min(data.len());
                                    match served.write(
                                        &path,
                                        at as u64,
                                        data.len() as u64,
                                        &hash,
                                        &data[at..end],
                                    ) {
                                        Ok(Some(entry)) => break Reply::Wrote(entry),
                                        Ok(None) => at = end,
                                        Err(e) => break Reply::Failed(e),
                                    }
                                }
                            }
                            Op::Remove { path } => {
                                served.remove(&path).map_or_else(Reply::Failed, |()| Reply::Removed)
                            }
                        };
                        desk.reply(q.n, reply);
                    }
                }
            }
        })
    }

    #[test]
    fn the_engine_syncs_through_a_carrier_to_another_folder() {
        let here = temp("here");
        let there = temp("there");
        let state = temp("state");
        fs::write(here.join("a.self"), "one\ntwo\nthree\n").unwrap();
        fs::create_dir_all(there.join("notes")).unwrap();
        // Big enough to go in several pieces.
        let big: Vec<u8> = (0..300_000_u32).map(|i| (i % 251) as u8).collect();
        fs::write(there.join("notes").join("b.bin"), &big).unwrap();
        fs::write(there.join("gone.self"), "bye").unwrap();

        let desk = Desk::new();
        let carrier = carry(desk.clone(), there.clone(), 64 * 1024);
        let mut place = desk.place(Duration::from_secs(10));
        let opt = Options { place: "Phone".into(), today: "2026-11-27".into(), ..Options::default() };
        let report = sync(&mut Folder::new(&here), &mut place, &state, &opt, &mut |_| ()).unwrap();
        drop(place);
        assert!(carrier.join().unwrap() >= 3);
        assert_eq!(report.count(What::Uploaded), 1);
        assert_eq!(report.count(What::Downloaded), 2);
        assert_eq!(fs::read(there.join("a.self")).unwrap(), b"one\ntwo\nthree\n");
        assert_eq!(fs::read(here.join("notes").join("b.bin")).unwrap(), big);

        // Edited on both sides: merged. Removed there: here it goes to the folder's trash.
        fs::write(here.join("a.self"), "ONE\ntwo\nthree\n").unwrap();
        fs::write(there.join("a.self"), "one\ntwo\nTHREE\n").unwrap();
        fs::remove_file(there.join("gone.self")).unwrap();
        let desk = Desk::new();
        let carrier = carry(desk.clone(), there.clone(), 64 * 1024);
        let mut place = desk.place(Duration::from_secs(10));
        let report = sync(&mut Folder::new(&here), &mut place, &state, &opt, &mut |_| ()).unwrap();
        drop(place);
        carrier.join().unwrap();
        assert_eq!(report.count(What::Merged), 1, "{report:?}");
        assert_eq!(report.count(What::RemovedHere), 1, "{report:?}");
        assert_eq!(fs::read_to_string(here.join("a.self")).unwrap(), "ONE\ntwo\nTHREE\n");
        assert_eq!(fs::read_to_string(there.join("a.self")).unwrap(), "ONE\ntwo\nTHREE\n");
        assert!(!here.join("gone.self").exists());
        assert_eq!(fs::read_to_string(here.join(".trash").join("gone.self")).unwrap(), "bye");

        // Removed here: there it goes to that folder's trash too.
        fs::remove_file(here.join("a.self")).unwrap();
        let desk = Desk::new();
        let carrier = carry(desk.clone(), there.clone(), 64 * 1024);
        let mut place = desk.place(Duration::from_secs(10));
        let report = sync(&mut Folder::new(&here), &mut place, &state, &opt, &mut |_| ()).unwrap();
        drop(place);
        carrier.join().unwrap();
        assert_eq!(report.count(What::RemovedThere), 1, "{report:?}");
        assert!(!there.join("a.self").exists());
        assert_eq!(fs::read_to_string(there.join(".trash").join("a.self")).unwrap(), "ONE\ntwo\nTHREE\n");
        for d in [here, there, state] {
            let _ = fs::remove_dir_all(d);
        }
    }

    #[test]
    fn a_carrier_that_goes_quiet_is_the_place_out_of_reach() {
        let desk = Desk::new();
        let mut place = desk.place(Duration::from_millis(200));
        let started = Instant::now();
        let got = place.list();
        assert!(matches!(&got, Err(PlaceError::Offline(_))), "{got:?}");
        assert!(
            started.elapsed() >= Duration::from_millis(180) && started.elapsed() < Duration::from_secs(3)
        );
        // The question it gave up on is not taken after all, and its late answer is let go.
        assert_eq!(desk.next(Duration::from_millis(10)), Taken::Nothing);
        assert!(!desk.reply(5, Reply::Removed));
        // A carrier that says it is still at it keeps the engine waiting.
        let d2 = desk.clone();
        let keeper = std::thread::spawn(move || {
            let Taken::Question(q) = d2.next(Duration::from_secs(5)) else { panic!("no question") };
            for _ in 0..4 {
                std::thread::sleep(Duration::from_millis(100));
                d2.alive();
            }
            d2.reply(q.n, Reply::Removed)
        });
        assert_eq!(place.remove("a.self"), Ok(()));
        assert!(keeper.join().unwrap());
        // When the engine is done, the carrier hears so.
        drop(place);
        assert_eq!(desk.next(Duration::from_secs(1)), Taken::Closed);
        assert!(desk.is_closed());
    }

    #[test]
    fn an_answer_of_the_wrong_kind_or_a_failure_is_an_error() {
        let desk = Desk::new();
        let d2 = desk.clone();
        let carrier = std::thread::spawn(move || {
            for reply in [Reply::Removed, Reply::Failed(PlaceError::NotFound("x.self".into()))] {
                let Taken::Question(q) = d2.next(Duration::from_secs(5)) else { panic!("no question") };
                d2.reply(q.n, reply);
            }
        });
        let mut place = desk.place(Duration::from_secs(5));
        assert!(matches!(place.list(), Err(PlaceError::Other(_))));
        assert_eq!(place.read("x.self"), Err(PlaceError::NotFound("x.self".into())));
        carrier.join().unwrap();
    }
}
