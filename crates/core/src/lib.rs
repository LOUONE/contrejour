//! Reads a raw email and describes what is in it.
//!
//! This crate knows nothing about the web, so `cargo test` is enough to check it.
//! An email is written by a stranger: no input may make this code panic.

// Unlike `deny`, `forbid` cannot be switched off further down in the code.
#![forbid(unsafe_code)]

pub mod analyse;
pub mod attachments;
pub mod brand;
pub mod calibration;
pub mod chars;
mod contributions;
pub mod email;
pub mod entropy;
pub mod evidence;
pub mod features;
pub mod filetypes;
pub mod headers;
pub mod html;
pub mod lexicon;
pub mod links;
pub mod lists;
pub mod model;
mod page;
pub mod parse;
pub mod policy;
pub mod psl;
pub mod report;
pub mod scrub;
pub mod shap;
pub mod sheet;
mod summarise;
mod summary;
pub mod tfidf;
pub mod tree;
pub mod urls;
pub mod vocabulary;

pub use summarise::summarise;
pub use summary::{Attachment, Summary};
