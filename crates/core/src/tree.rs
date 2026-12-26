//! One decision tree. The walk down the tree is still to write.

use serde::Deserialize;

/// What is under a node: another node, or a leaf. Each one holds its number in the lists of [`Tree`].
///
/// The file writes one integer: zero or more for a node, `-n - 1` for the leaf `n`. An `enum` says the
/// same thing without a rule to remember, and `match` makes us handle both.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(from = "i32")]
pub enum Child {
    Node(usize),
    Leaf(usize),
}

impl From<i32> for Child {
    fn from(number: i32) -> Self {
        // `!n` flips every bit, which is `-n - 1` without any overflow.
        let index = |n: i32| usize::try_from(n).unwrap_or(usize::MAX);
        if number >= 0 {
            Self::Node(index(number))
        } else {
            Self::Leaf(index(!number))
        }
    }
}

/// Parallel lists: `feature[3]`, `threshold[3]`, `left[3]` and `right[3]` describe node 3.
#[derive(Debug, Clone, Deserialize)]
pub struct Tree {
    /// The column that each node looks at.
    pub feature: Vec<usize>,
    pub threshold: Vec<f64>,
    pub left: Vec<Child>,
    pub right: Vec<Child>,
    /// Training rows that went through each node.
    pub node_count: Vec<f64>,
    pub leaf_value: Vec<f64>,
    pub leaf_count: Vec<f64>,
}

impl Tree {
    /// Where the walk starts. A tree without any node is a single leaf.
    #[must_use]
    pub fn root(&self) -> Child {
        if self.feature.is_empty() {
            Child::Leaf(0)
        } else {
            Child::Node(0)
        }
    }

    /// The child of `node` that this email goes to: left when its value is less than or equal to the
    /// threshold. `None` when the node does not exist, which a checked model never does.
    #[must_use]
    pub fn next(&self, node: usize, features: &[f64]) -> Option<Child> {
        let value = features.get(*self.feature.get(node)?)?;
        if value <= self.threshold.get(node)? {
            self.left.get(node).copied()
        } else {
            self.right.get(node).copied()
        }
    }

    /// What this tree says about one email: the value of the leaf where it arrives.
    #[must_use]
    pub fn value(&self, _features: &[f64]) -> f64 {
        0.0 // TODO: write this function.
    }
}
