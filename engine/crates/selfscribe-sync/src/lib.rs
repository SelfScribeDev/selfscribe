//! Keeps a folder of documents in step with another place (D181).
//!
//! One engine (`run::sync`) and a small adapter per kind of storage (`Place`): another
//! folder or a network share, WebDAV, S3-compatible storage, SFTP, FTPS, Google Drive, a git
//! repository, and most of them sealed, so that the place holds only what it cannot read.
//! Another device of one's own is a place too (D271): `bridge` on the device that syncs,
//! `serve` on the one that answers it.

pub mod bridge;
pub mod config;
pub mod drive;
pub mod git;
pub mod http;
pub mod merge;
pub mod place;
pub mod run;
pub mod s3;
pub mod sealed;
pub mod serve;
pub mod shell;
pub mod webdav;

pub use config::{valid_id, Setup, Where};
pub use merge::merge3;
pub use place::{ignored, safe_path, Entry, Finished, Folder, Place, PlaceError};
pub use run::{hash_of, sync, Done, Known, Manifest, Options, Report, SyncError, What};
