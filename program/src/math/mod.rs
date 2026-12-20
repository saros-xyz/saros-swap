//! Math operations using unsigned integers
//!
//! Ported unchanged from `spl-math` 0.1.0 (Apache-2.0, Solana Maintainers), the
//! version the program used before. `spl-math` has no release on a Solana SDK
//! that supports SBPF v3, and pulls in an old `solana-program`. Only the modules
//! the curves use are kept: `checked_ceil_div`, `precise_number` and `uint`.
//! Keep this code unchanged: pool math, including rounding, depends on it.

// The vendored code and the `uint` 0.8 macros predate these lints. They were
// hidden while the code lived in a dependency.
#![allow(deprecated, semicolon_in_expressions_from_non_local_macros)]

pub mod checked_ceil_div;
pub mod precise_number;
pub mod uint;
