//! `selfscribe`: the same tool as `self`, under its long name (D121).
#![forbid(unsafe_code)]

// Native binaries ship with mimalloc (D68).
#[global_allocator]
static GLOBAL: mimalloc::MiMalloc = mimalloc::MiMalloc;

fn main() {
    std::process::exit(selfscribe_cli::run(&selfscribe_cli::argv()));
}
