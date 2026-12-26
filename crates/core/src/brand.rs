//! Brands in a display name. `brand_mismatch` is still to write.

/// The display name names a brand that the domain of the sender does not contain.
///
/// `"PayPal Security"` written from `evil.example` is a mismatch. From `secure-paypal.example` it is
/// not: this feature stays silent there, and another one looks at the address.
///
/// `name` and `sender_domain` can be missing. `None` is what Python writes `None`, except that the
/// compiler makes you handle it.
#[must_use]
pub fn brand_mismatch(_name: Option<&str>, _sender_domain: Option<&str>) -> bool {
    false // TODO: write this function.
}
