//! From the sum of the trees to a score that can be read as a frequency.

use serde::Deserialize;

/// Log-odds to a probability: 0 gives 0.5, and large numbers come close to 1.
///
/// Two forms of the same function: `exp` never gets a large positive argument.
#[must_use]
pub fn sigmoid(x: f64) -> f64 {
    if x >= 0.0 {
        1.0 / (1.0 + (-x).exp())
    } else {
        x.exp() / (1.0 + x.exp())
    }
}

/// How the probability of the model becomes the share of phishing seen at that level on validation.
///
/// In the file, `"method"` says which one of the two it is. Rust reads it into an `enum`, so the
/// fields of the other method do not exist, and `match` must handle both.
#[derive(Debug, Clone, Deserialize)]
#[serde(tag = "method", rename_all = "lowercase")]
pub enum Calibration {
    /// A logistic regression on the log-odds.
    Sigmoid {
        clip: f64,
        slope: f64,
        intercept: f64,
    },
    /// Straight lines between the points `(x, y)`, constant outside.
    Isotonic { x: Vec<f64>, y: Vec<f64> },
}

impl Calibration {
    /// Says what would make [`Calibration::apply`] meaningless.
    ///
    /// # Errors
    ///
    /// A clip outside `]0, 0.5[`, no point at all, two lists of different lengths, or points that are
    /// not in order.
    pub fn check(&self) -> Result<(), &'static str> {
        match self {
            Self::Sigmoid { clip, .. } if *clip <= 0.0 || *clip >= 0.5 => {
                Err("the clip is out of range")
            }
            Self::Isotonic { x, y } if x.is_empty() || x.len() != y.len() => {
                Err("the points are missing or incomplete")
            }
            Self::Isotonic { x, .. } if !x.is_sorted() => Err("the points are not in order"),
            _ => Ok(()),
        }
    }

    /// The calibrated score.
    #[must_use]
    pub fn apply(&self, probability: f64) -> f64 {
        match self {
            Self::Sigmoid {
                clip,
                slope,
                intercept,
            } => {
                // Not `clamp`: it panics when its bounds are in the wrong order.
                let p = probability.max(*clip).min(1.0 - clip);
                sigmoid(slope * (p / (1.0 - p)).ln() + intercept)
            }
            Self::Isotonic { x, y } => interpolate(x, y, probability).unwrap_or(probability),
        }
    }
}

/// `None` only when there is no point, or fewer `y` than `x`. The `?` leaves the function with `None`
/// as soon as a value is missing.
fn interpolate(x: &[f64], y: &[f64], at: f64) -> Option<f64> {
    if at <= *x.first()? {
        return y.first().copied();
    }
    if at >= *x.last()? {
        return y.last().copied();
    }
    // The first point at or after `at`: `bisect_left` in Python.
    let right = x.partition_point(|&point| point < at);
    let left = right.checked_sub(1)?;
    let (x0, x1, y0, y1) = (x.get(left)?, x.get(right)?, y.get(left)?, y.get(right)?);
    // Written from the left point: where the curve is flat the result is exactly `y0`, so a score
    // equal to a threshold stays equal to it.
    Some(y0 + (y1 - y0) / (x1 - x0) * (at - x0))
}
