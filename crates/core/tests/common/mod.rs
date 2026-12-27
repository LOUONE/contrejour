//! What several test files need. A folder with a `mod.rs` is not a test file of its own.

use std::path::{Path, PathBuf};

/// The folders of the two artifacts: a toy one, small enough to be broken on purpose, and the real one
/// that the page uses. Both hold the answers of Python for the same 41 made-up emails.
pub fn artifacts() -> [PathBuf; 2] {
    let here = Path::new(env!("CARGO_MANIFEST_DIR"));
    [here.join("tests/toy"), here.join("../../artifact")]
}
