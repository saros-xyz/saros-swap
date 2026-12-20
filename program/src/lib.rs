#![deny(missing_docs)]

//! An Uniswap-like program for the Solana blockchain.

pub mod constraints;
pub mod curve;
pub mod error;
pub mod instruction;
pub mod math;
pub mod processor;
pub mod state;

#[cfg(not(feature = "no-entrypoint"))]
mod entrypoint;

// Export current sdk types for downstream users building with a different sdk version
pub use solana_program;

// `localhost` swaps in a test owner/rescue key and re-enables single-sided ops:
// it must never end up in a deployable build.
#[cfg(all( feature = "localhost", any(feature = "mainnet", feature = "devnet", feature = "production")
))]
compile_error!("the `localhost` feature cannot be combined with `mainnet`, `devnet` or `production`");

#[cfg(feature = "mainnet")]
solana_program::declare_id!("SSwapUtytfBdBn1b9NUGG6foMVPtcWgpRU32HToDUZr");

#[cfg(feature = "devnet")]
solana_program::declare_id!("SSStkgZHW17LRbGUFSDQqzZ4jMXpfmVxHDbWwMaFEXE");

#[cfg(all(not(feature = "mainnet"), not(feature = "devnet")))]
solana_program::declare_id!("StaGHXrozaggJ7a9Y8U5ak5NxxZgYVdrBG9kQwbHAes");
