//! One decision tree, and the walk from its root to a leaf.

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

/// The deepest tree that we accept. The trees of the real model have 31 leaves, so 30 levels at most.
/// `TreeSHAP` calls itself once per level, and a tree deep enough would fill the stack.
const MAX_DEPTH: usize = 64;

impl Tree {
    /// Proves that these lists describe a tree, so that a walk always ends on a leaf.
    ///
    /// # Errors
    ///
    /// Says what is wrong.
    ///
    /// The numbers of the nodes grow on the way down, so a walk cannot come back. And every node and
    /// every leaf has exactly one parent. Without this second rule, 60 nodes whose two children are the
    /// same next node would make 2^60 paths.
    pub fn check(&self, columns: usize) -> Result<(), &'static str> {
        self.check_lists(columns)?;
        // `None` until we meet the parent. The root is at depth 0.
        let mut node_depth = vec![None; self.feature.len()];
        let mut leaf_seen = vec![false; self.leaf_value.len()];
        if let Some(root) = node_depth.first_mut() {
            *root = Some(0);
        }
        for (node, (left, right)) in self.left.iter().zip(&self.right).enumerate() {
            // A parent has a smaller number than its children, so its depth is known by now.
            let depth = node_depth.get(node).copied().flatten();
            let depth = 1 + depth.ok_or("a node has no parent before it")?;
            if depth > MAX_DEPTH {
                return Err("too deep");
            }
            for child in [left, right] {
                let is_new = match *child {
                    Child::Node(next) if next <= node => {
                        return Err("a child does not come after its parent");
                    }
                    Child::Node(next) => {
                        let place = node_depth.get_mut(next).ok_or("a child is out of range")?;
                        place.replace(depth).is_none()
                    }
                    Child::Leaf(leaf) => {
                        let seen = leaf_seen.get_mut(leaf).ok_or("a leaf is out of range")?;
                        !std::mem::replace(seen, true)
                    }
                };
                if !is_new {
                    return Err("a node or a leaf has two parents");
                }
            }
        }
        Ok(())
    }

    /// The part of [`Tree::check`] that looks at the lists one by one.
    fn check_lists(&self, columns: usize) -> Result<(), &'static str> {
        let nodes = self.feature.len();
        let per_node = [
            self.threshold.len(),
            self.left.len(),
            self.right.len(),
            self.node_count.len(),
            // One leaf more than nodes: true for any tree where each node has two children.
            self.leaf_value.len().saturating_sub(1),
            self.leaf_count.len().saturating_sub(1),
        ];
        if per_node.iter().any(|&len| len != nodes)
            || self.leaf_value.len() != self.leaf_count.len()
        {
            return Err("its lists have different lengths");
        }
        if self.leaf_value.is_empty() {
            return Err("it has no leaf");
        }
        if self.feature.iter().any(|&column| column >= columns) {
            return Err("a column is out of range");
        }
        // The counts become shares, and a hidden feature with a share of zero would divide by zero.
        let mut counts = self.node_count.iter().chain(&self.leaf_count);
        if nodes > 0 && counts.any(|&count| count <= 0.0) {
            return Err("a node or a leaf has no training row");
        }
        Ok(())
    }

    /// Training rows that went through a node or a leaf. Zero when it does not exist.
    #[must_use]
    pub fn count(&self, child: Child) -> f64 {
        let count = match child {
            Child::Node(node) => self.node_count.get(node),
            Child::Leaf(leaf) => self.leaf_count.get(leaf),
        };
        count.copied().unwrap_or(0.0)
    }

    /// The mean output over the training rows: what the tree says about an unknown email.
    #[must_use]
    pub fn expected_value(&self) -> f64 {
        // A tree that is a single leaf may have no count at all.
        if let [only] = self.leaf_value[..] {
            return only;
        }
        let rows: f64 = self.leaf_count.iter().sum();
        let leaves = self.leaf_count.iter().zip(&self.leaf_value);
        leaves.map(|(count, value)| count / rows * value).sum()
    }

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
    ///
    /// The walk ends because [`Tree::check`] refuses a child that does not come after its parent. In a
    /// tree that passed it, nothing is missing either, so the 0 is never used.
    #[must_use]
    pub fn value(&self, features: &[f64]) -> f64 {
        let mut place = self.root();
        loop {
            match place {
                Child::Leaf(leaf) => return self.leaf_value.get(leaf).copied().unwrap_or(0.0),
                Child::Node(node) => match self.next(node, features) {
                    Some(child) => place = child,
                    None => return 0.0,
                },
            }
        }
    }
}
