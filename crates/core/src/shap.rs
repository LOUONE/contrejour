//! How much each feature moved the margin, with `TreeSHAP`.
//!
//! # The question
//!
//! A tree says 1.8 for this email, and 0.2 on average over the training rows. Which feature is
//! responsible for which part of the difference?
//!
//! Shapley's answer: reveal the features one at a time, in every possible order, and look at the
//! change each time. The contribution of a feature is its average change over all the orders.
//!
//! What does a tree say when a feature is not revealed? At a test on this feature, it follows both
//! branches and mixes the two answers, with the share of the training rows that went each way.
//!
//! # One leaf at a time
//!
//! Trying every order would take forever, but the output of a tree is a sum over its leaves, so we can
//! explain each leaf alone. Take a leaf under three tests, on the features A, B and C. For a set S of
//! revealed features, the part of the email that arrives there is a product with one factor per
//! feature:
//!
//! - revealed: 1 if the email passes the tests on this feature, 0 if it does not;
//! - not revealed: the share of the training rows that passes them.
//!
//! The other features change nothing here. Shapley's average is then a sum over the sets S that do not
//! hold the feature we explain, and each set weighs the share of the orders that reveal S first, then
//! this feature. This share depends only on the **size** of S. So we never list the sets: we keep one
//! number per size, the total of all the sets of that size. [`SubsetWeights`] does it, and adding a
//! feature costs one pass over a short list.
//!
//! # Compared with `reader.py`
//!
//! Python follows the paper of Lundberg (2018, algorithm 2). It carries the weights down the tree, so
//! it copies them at each step, and it must take a feature out of them when it meets it twice. Here the
//! path down the tree holds only the tests, and the weights are computed once, at the leaf. The result
//! is the same, up to the last digits.

use crate::tree::{Child, Tree};

/// Adds to `out`, column by column, the contribution of each feature to the output of this tree.
pub fn add_contributions(tree: &Tree, features: &[f64], out: &mut [f64]) {
    let mut walk = Walk {
        tree,
        features,
        out,
        path: Vec::new(),
        weights: SubsetWeights::default(),
    };
    walk.visit(tree.root());
}

/// What the tests on one feature, between the root and the current node, say together.
#[derive(Debug, Clone, Copy)]
struct Step {
    feature: usize,
    /// The share of the training rows that passes these tests: the factor of a hidden feature.
    share: f64,
    /// Does this email pass them? The factor of a revealed feature is 1 or 0.
    passes: bool,
}

/// What stays the same during the visit of one tree. `'a` says that the tree, the features and the
/// output live elsewhere, at least as long as this value: we only borrow them.
struct Walk<'a> {
    tree: &'a Tree,
    features: &'a [f64],
    out: &'a mut [f64],
    /// One step per feature met on the way down, each feature once.
    path: Vec<Step>,
    /// Kept between two leaves to reuse its memory.
    weights: SubsetWeights,
}

impl Walk<'_> {
    /// Visits everything under `child`, on both sides of each test.
    fn visit(&mut self, child: Child) {
        match child {
            Child::Leaf(leaf) => self.explain_leaf(leaf),
            Child::Node(node) => {
                // A checked tree has all of this. If a part is missing, there is nothing to explain.
                let tree = self.tree;
                let (Some(&feature), Some(&left), Some(&right)) = (
                    tree.feature.get(node),
                    tree.left.get(node),
                    tree.right.get(node),
                ) else {
                    return;
                };
                let rows = tree.count(child);
                let taken = tree.next(node, self.features);
                for side in [left, right] {
                    self.visit_side(side, feature, tree.count(side) / rows, taken == Some(side));
                }
            }
        }
    }

    /// Adds one test to the path, visits what is under it, then puts the path back as it was.
    fn visit_side(&mut self, side: Child, feature: usize, share: f64, passes: bool) {
        // A feature can be tested twice on the way down. It is still one feature: the two shares are
        // multiplied, and the email must pass both tests.
        let known = self.path.iter().position(|step| step.feature == feature);
        if let Some(step) = known.and_then(|place| self.path.get_mut(place)) {
            let before = *step;
            step.share *= share;
            step.passes &= passes;
            self.visit(side);
            // The visit gave us back the same path, so the step is still at the same place.
            if let Some(step) = known.and_then(|place| self.path.get_mut(place)) {
                *step = before;
            }
        } else {
            self.path.push(Step {
                feature,
                share,
                passes,
            });
            self.visit(side);
            self.path.pop();
        }
    }

    /// Shares the value of one leaf between the features of the path.
    fn explain_leaf(&mut self, leaf: usize) {
        let Some(value) = self.tree.leaf_value.get(leaf) else {
            return;
        };
        self.weights.restart();
        for step in &self.path {
            self.weights.add(step);
        }
        // Revealing a feature that fails its test always costs the same, whatever its share.
        let failure = self.weights.effect_of_a_failure();
        for step in &self.path {
            let effect = if step.passes {
                self.weights.effect_of_a_pass(step.share)
            } else {
                failure
            };
            if let Some(total) = self.out.get_mut(step.feature) {
                *total += effect * value;
            }
        }
    }
}

/// The number at position k is the total over all the sets of k revealed features: for each set, the
/// product of the factors, times the share of the orders that reveal this set first.
///
/// With d features on the path, that share is `k! (d - k)! / (d + 1)!`: we count the orders of the d
/// features and of one more, which comes just after the set.
#[derive(Debug, Default)]
struct SubsetWeights(Vec<f64>);

impl SubsetWeights {
    /// No feature yet. There is one set, the empty one, and its weight is 1.
    fn restart(&mut self) {
        self.0.clear();
        self.0.push(1.0);
    }

    /// One more feature (`extended` in Python). A set of k features either leaves the new one hidden,
    /// and it was already a set of k, or reveals it, and it was a set of k - 1.
    fn add(&mut self, step: &Step) {
        let passes = if step.passes { 1.0 } else { 0.0 };
        let len = real(self.0.len());
        self.0.push(0.0);
        let mut one_smaller = 0.0;
        for (k, weight) in self.0.iter_mut().enumerate() {
            let k = real(k);
            let same_size = *weight;
            *weight = (step.share * same_size * (len - k) + passes * one_smaller * k) / (len + 1.0);
            one_smaller = same_size;
        }
    }

    /// The effect of revealing a feature that passes its tests: its factor goes from `share` to 1.
    ///
    /// The sets must not hold the feature itself, so we first undo its `add` (`unwound` in Python),
    /// from the largest set to the smallest. We only need the total, so nothing is written.
    fn effect_of_a_pass(&self, share: f64) -> f64 {
        let Some((largest, smaller)) = self.0.split_last() else {
            return 0.0;
        };
        let len = real(self.0.len());
        let mut total = 0.0;
        let mut revealed = *largest;
        for (k, weight) in smaller.iter().enumerate().rev() {
            let k = real(k);
            let without = revealed * len / (k + 1.0);
            total += without;
            revealed = weight - without * share * (len - 1.0 - k) / len;
        }
        total * (1.0 - share)
    }

    /// The effect of revealing a feature that fails: its factor goes from its share to 0.
    ///
    /// No set that reveals it has any weight, so undoing its `add` is a division by its share. The
    /// factor of the effect is minus the same share, and the two cancel out.
    fn effect_of_a_failure(&self) -> f64 {
        let len = real(self.0.len());
        let sizes = self
            .0
            .iter()
            .enumerate()
            .take(self.0.len().saturating_sub(1));
        -sizes
            .map(|(k, weight)| weight * len / (len - 1.0 - real(k)))
            .sum::<f64>()
    }
}

/// Rust never mixes integers and floats by itself, unlike Python.
#[expect(
    clippy::cast_precision_loss,
    reason = "exact below 2^53, and a path has at most 64 features"
)]
fn real(n: usize) -> f64 {
    n as f64
}
