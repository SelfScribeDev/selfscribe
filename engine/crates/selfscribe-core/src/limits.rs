//! Hard limits (03 §4, D55). Exceeding one yields a diagnostic, never a panic.

/// Maximum node depth: nest, non-verbatim blocks, includes and imports combined.
pub const MAX_DEPTH: usize = 64;
/// Maximum inline recursion depth.
pub const MAX_INLINE_DEPTH: usize = 32;
/// Maximum pattern length in literal characters (D27).
pub const MAX_PATTERN_LEN: usize = 256;
/// Maximum capture slots per pattern (D25).
pub const MAX_SLOTS: u8 = 9;
/// Template lines one `rewrite block` rule may have (D255).
pub const MAX_REWRITE_LINES: usize = 256;
/// Largest text one rewritten block may become, in bytes (D255).
pub const MAX_REWRITE_BYTES: usize = 1 << 20;
/// Allowed range for `set indent` (D19).
pub const INDENT_RANGE: core::ops::RangeInclusive<u32> = 1..=16;
