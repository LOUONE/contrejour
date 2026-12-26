//! The only door between JavaScript and the Rust core.
//!
//! The WASM has its own memory, a single block of bytes, and it cannot see the objects of JavaScript.
//! So everything that crosses the border is copied: `wasm-bindgen` writes a `Uint8Array` into this
//! memory before the call, and reads the string of the answer from it after. It is closer to sending
//! bytes to another process than to calling a C extension of Python, which shares the objects.
//!
//! This is why an answer is one string of JSON: one copy, instead of one call for each field.

mod text_decoder;

use contrejour_core::analyse::report;
use contrejour_core::model::Model;
use contrejour_core::parse::parse_email_with;
use wasm_bindgen::JsError;
use wasm_bindgen::prelude::wasm_bindgen;

use text_decoder::decode_asian;

/// The core with its model. JavaScript holds it as an object, but only sees a number: the place of
/// this value in the memory of the WASM.
///
/// Reading and checking the model costs much more than an email, so it is done once and kept, as
/// with a `self.model` set in `__init__`. The garbage collector of JavaScript does not see the size of
/// this memory: call `free()` when the object is no longer needed.
#[wasm_bindgen]
pub struct Core {
    model: Model,
}

#[wasm_bindgen]
impl Core {
    /// `new Core(model, vocab)` in JavaScript, with the bytes of `model.json` and `vocab.bin`.
    ///
    /// The two files are copied, then read into the trees and the table of terms.
    ///
    /// # Errors
    ///
    /// JavaScript gets an exception, always with the same message: the details of [`Model::load`]
    /// are for the tests of the core, not for the reader of an email.
    #[wasm_bindgen(constructor)]
    pub fn new(model: &[u8], vocab: &[u8]) -> Result<Core, JsError> {
        match Model::load(model, vocab) {
            Ok(model) => Ok(Self { model }),
            Err(_) => Err(JsError::new("the files of the model are not valid")),
        }
    }

    /// Everything that we say about a raw email, as the JSON of `Report` in `web/src/report.ts`.
    ///
    /// The bytes of the email are copied in, and the JSON is copied out. The model stays where it is.
    #[must_use]
    pub fn analyse(&self, bytes: &[u8]) -> String {
        let email = parse_email_with(bytes, decode_asian);
        to_json(&report(&email, &self.model, bytes))
    }
}

/// Summarises a raw email and returns the summary as JSON.
#[must_use]
#[wasm_bindgen]
pub fn summarise(bytes: &[u8]) -> String {
    to_json(&contrejour_core::summarise(bytes))
}

/// Plain strings and numbers always serialise. The fallback is here so that no code path panics.
fn to_json(value: &impl serde::Serialize) -> String {
    serde_json::to_string(value).unwrap_or_default()
}
