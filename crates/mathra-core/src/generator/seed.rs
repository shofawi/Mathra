/// Maximum resampling attempts before activating Smart Perturbation fallback.
pub const MAX_RETRIES: u32 = 30;

/// Golden ratio 64-bit odd constant used to decorrelate `(base_seed, attempt)`.
const GOLDEN_GAMMA: u64 = 0x9E37_79B9_7F4A_7C15;

/// Pure-Rust SplitMix64 mixing function (100% deterministic across platforms).
#[must_use]
pub fn splitmix64(mut x: u64) -> u64 {
    x = x.wrapping_add(GOLDEN_GAMMA);
    let mut z = x;
    z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
    z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
    z ^ (z >> 31)
}

/// Maximum JS lossless integer bound (`50-bit` safe seed range matching `generator_cmd.rs`).
const MAX_JS_SAFE_SEED: u64 = 900_000_000_000_000;

/// Derives a non-colliding retry seed from `(base_seed, attempt)`.
///
/// For `attempt == 0`, returns `base_seed`; for `attempt > 0`, mixes with
/// `attempt * GOLDEN_GAMMA` and folds into `1..=MAX_JS_SAFE_SEED` so `resolved_seed`
/// always stays lossless across Rust <-> JavaScript IPC.
#[must_use]
pub fn derive_attempt_seed(base_seed: u64, attempt: u32) -> u64 {
    if attempt == 0 {
        base_seed
    } else {
        (splitmix64(base_seed ^ u64::from(attempt).wrapping_mul(GOLDEN_GAMMA)) % MAX_JS_SAFE_SEED)
            + 1
    }
}

/// Minimal deterministic PRNG backed by SplitMix64 (zero external crate dependencies).
#[derive(Debug, Clone)]
pub struct SeededRng {
    state: u64,
}

impl SeededRng {
    #[must_use]
    pub fn new(seed: u64) -> Self {
        Self { state: seed }
    }

    pub fn next_u64(&mut self) -> u64 {
        self.state = self.state.wrapping_add(GOLDEN_GAMMA);
        let mut z = self.state;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }

    /// Inclusive signed integer range `[min, max]`.
    pub fn gen_range_i64(&mut self, min: i64, max: i64) -> i64 {
        if min >= max {
            return min;
        }
        let span = u128::from(max.abs_diff(min)) + 1;
        let offset = (u128::from(self.next_u64()) % span) as u64;
        min.wrapping_add_unsigned(offset)
    }

    /// Inclusive `usize` range `[min, max]`.
    pub fn gen_range_usize(&mut self, min: usize, max: usize) -> usize {
        if min >= max {
            return min;
        }
        let span = (max - min) as u64 + 1;
        min + (self.next_u64() % span) as usize
    }

    pub fn gen_bool(&mut self) -> bool {
        (self.next_u64() & 1) == 1
    }

    /// Deterministic Fisher-Yates shuffle.
    pub fn shuffle<T>(&mut self, slice: &mut [T]) {
        if slice.len() <= 1 {
            return;
        }
        for i in (1..slice.len()).rev() {
            let j = (self.next_u64() % (i as u64 + 1)) as usize;
            slice.swap(i, j);
        }
    }
}
