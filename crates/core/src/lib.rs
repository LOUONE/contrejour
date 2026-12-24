//! Reads a raw email and describes what is in it.
//!
//! This crate knows nothing about the web, so `cargo test` is enough to check it.
//! An email is written by a stranger: no input may make this code panic.

// Unlike `deny`, `forbid` cannot be switched off further down in the code.
#![forbid(unsafe_code)]

mod summarise;
mod summary;

pub use summarise::summarise;
pub use summary::{Attachment, Summary};
