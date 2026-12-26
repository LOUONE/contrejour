//! The only door between JavaScript and the Rust core.

pub mod text_decoder;

use wasm_bindgen::prelude::wasm_bindgen;

/// Summarises a raw email and returns the summary as JSON.
#[must_use]
#[wasm_bindgen]
pub fn summarise(bytes: &[u8]) -> String {
    let summary = contrejour_core::summarise(bytes);
    // Plain strings and numbers always serialise. The fallback is here so that no code path panics.
    serde_json::to_string(&summary).unwrap_or_default()
}
