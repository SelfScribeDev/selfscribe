//! `self`: the Selfscribe command line. The tool itself is the library (`lib.rs`).
#![forbid(unsafe_code)]

// Native binaries ship with mimalloc (D68).
#[global_allocator]
static GLOBAL: mimalloc::MiMalloc = mimalloc::MiMalloc;

fn main() {
    std::process::exit(selfscribe_cli::run(&selfscribe_cli::argv()));
}
