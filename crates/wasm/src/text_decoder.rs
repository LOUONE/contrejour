//! Lends the tables of the browser to the core, for the Chinese, Japanese and Korean charsets.
//!
//! We declare the three JavaScript functions that we need, instead of adding `web-sys`: the WASM is
//! smaller, and there is one dependency less.

use wasm_bindgen::JsValue;
use wasm_bindgen::prelude::wasm_bindgen;

#[wasm_bindgen]
extern "C" {
    /// `{}`, to which we give a field `fatal`.
    #[wasm_bindgen(js_name = Object)]
    type Options;

    #[wasm_bindgen(constructor, js_class = "Object")]
    fn new() -> Options;

    #[wasm_bindgen(method, setter)]
    fn set_fatal(this: &Options, fatal: bool);

    type TextDecoder;

    // `catch` turns a JavaScript exception into a `Result`. Without it, the WASM would stop there.
    #[wasm_bindgen(constructor, catch)]
    fn new(label: &str, options: &Options) -> Result<TextDecoder, JsValue>;

    #[wasm_bindgen(method, catch)]
    fn decode(this: &TextDecoder, bytes: &[u8]) -> Result<String, JsValue>;
}

/// A `contrejour_core::parse::AsianDecoder`. With `strict`, broken bytes give `None`.
#[must_use]
pub fn decode_asian(label: &str, bytes: &[u8], strict: bool) -> Option<String> {
    let options = Options::new();
    options.set_fatal(strict);
    let decoder = TextDecoder::new(label, &options).ok()?;
    decoder.decode(bytes).ok()
}
