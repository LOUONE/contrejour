//! The terms that the model knows. The file holds their hashes, not their text.
//!
//! `vocab.bin` is made of a header of 16 bytes, then three lists of the same length: the hashes (8
//! bytes each), the IDF weights (4 bytes) and the columns (4 bytes). All numbers are little-endian.

const MAGIC: &[u8; 8] = b"MGVOCAB1";
const HEADER: usize = 16;

/// The FNV-1a hash, fed piece by piece.
///
/// Feeding `"w:"`, then `"hello"`, gives the same number as feeding `"w:hello"`. So a term never has
/// to be copied into a string of its own before we look it up.
#[derive(Debug, Clone, Copy)]
pub struct Fnv1a(u64);

impl Default for Fnv1a {
    fn default() -> Self {
        Self(0xcbf2_9ce4_8422_2325)
    }
}

impl Fnv1a {
    /// Takes the hash by value and returns the next one, so that calls can be chained.
    #[must_use]
    pub fn with(self, bytes: &[u8]) -> Self {
        // `wrapping_mul` keeps the low 64 bits, like `% 2**64` in Python, where integers never overflow.
        Self(bytes.iter().fold(self.0, |hash, &byte| {
            (hash ^ u64::from(byte)).wrapping_mul(0x0100_0000_01b3)
        }))
    }

    #[must_use]
    pub fn finish(self) -> u64 {
        self.0
    }
}

/// The hash of some bytes in one go.
#[must_use]
pub fn fnv1a_64(bytes: &[u8]) -> u64 {
    Fnv1a::default().with(bytes).finish()
}

/// What the model knows about a term.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Entry {
    /// High for a rare term, low for a common one.
    pub idf: f64,
    pub column: usize,
}

/// The known terms, sorted by hash.
#[derive(Debug, Clone)]
pub struct Vocabulary {
    hashes: Vec<u64>,
    entries: Vec<Entry>,
}

impl Vocabulary {
    /// Reads `vocab.bin`.
    ///
    /// # Errors
    ///
    /// Says what is wrong with the file: its magic, its length, or a value that no export writes.
    pub fn read(bytes: &[u8]) -> Result<Self, &'static str> {
        let mut rest = bytes;
        if rest.split_off(..MAGIC.len()) != Some(MAGIC) {
            return Err("not a vocabulary file");
        }
        let [count, _zero] = numbers(&mut rest, 2, u32::from_le_bytes)?[..] else {
            return Err("truncated");
        };
        let count = usize::try_from(count).map_err(|_| "too long")?;
        // Checked before anything is read. The multiplication could overflow on a false count.
        if count.checked_mul(16).and_then(|n| n.checked_add(HEADER)) != Some(bytes.len()) {
            return Err("its length does not match its number of terms");
        }
        let hashes = numbers(&mut rest, count, u64::from_le_bytes)?;
        let idfs = numbers(&mut rest, count, f32::from_le_bytes)?;
        let columns = numbers(&mut rest, count, u32::from_le_bytes)?;
        // The search below only works on a sorted list. Strictly: no hash is there twice.
        if !hashes.is_sorted_by(|a, b| a < b) {
            return Err("its hashes are not strictly increasing");
        }
        // With a weight of zero, a text could have a norm of zero, and we would divide by it.
        if !idfs.iter().all(|idf| idf.is_finite() && *idf > 0.0) {
            return Err("an IDF weight is not a positive number");
        }
        let entries = idfs.into_iter().zip(columns).map(|(idf, column)| Entry {
            idf: f64::from(idf),
            // A column too large for this machine is out of range, and the model refuses it.
            column: usize::try_from(column).unwrap_or(usize::MAX),
        });
        Ok(Self {
            entries: entries.collect(),
            hashes,
        })
    }

    /// The entry of a term, from its hash. `None` for a term that the model does not know.
    #[must_use]
    pub fn get(&self, hash: u64) -> Option<Entry> {
        // A sorted list and a search by halves, like `bisect`: smaller than a `dict`, and fast enough.
        let place = self.hashes.binary_search(&hash).ok()?;
        self.entries.get(place).copied()
    }

    /// The column of every term.
    pub fn columns(&self) -> impl Iterator<Item = usize> {
        self.entries.iter().map(|entry| entry.column)
    }
}

/// Takes `count` numbers from the front of `rest`, like `struct.unpack_from` with a format.
///
/// `N` is the size of one number in bytes. Rust finds it from the function that decodes it:
/// `u32::from_le_bytes` takes 4 bytes and `u64::from_le_bytes` takes 8.
fn numbers<const N: usize, T>(
    rest: &mut &[u8],
    count: usize,
    decode: fn([u8; N]) -> T,
) -> Result<Vec<T>, &'static str> {
    let size = count.checked_mul(N).ok_or("too long")?;
    let block = rest.split_off(..size).ok_or("truncated")?;
    let (items, _) = block.as_chunks::<N>();
    Ok(items.iter().map(|item| decode(*item)).collect())
}
