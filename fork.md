# Fork notes

Saros Swap is a fork of [SPL token-swap](https://github.com/solana-labs/solana-program-library/tree/9acb082dc38172827b3ef2b3ad40759cd17cbf8b/token-swap). This file records the program changes that make it behave differently from upstream, and how the Rust unit tests inherited from upstream were adapted to them. It is not a complete diff against upstream.

## Program changes

### 1. Fees are fixed for every pool

`Fees::unpack_from_slice` ignores the stored bytes and returns `Fees::default()`, which returns `constraints::FEES` instead of zero fees ([curve/fees.rs](program/src/curve/fees.rs), [constraints.rs](program/src/constraints.rs)). Introduced in `87d9c55` ("default fee for pool account", PR #2, Sep 2022).

Current `FEES`:

| Fee | Value |
| --- | --- |
| Trade fee | 25 / 10000 (0.25%) |
| Owner trade fee | 5 / 10000 (0.05%) |
| Owner withdraw fee | 0 / 0 (none) |
| Host fee | 20 / 100 of the owner trade fee |

What this means:

- Fees passed to `Initialize` are ignored. Every pool uses `FEES`, whatever is stored in its account.
- The fee bytes are still written to the pool account, but never read back.
- Because fees come from the program, not the pool account, changing `FEES` and upgrading the program changes the fees of every existing pool at once.
- `Fees::default()` no longer means "no fees". Code that needs zero fees must build them explicitly.

### 2. Production constraints are always on

The `#[cfg(feature = "production")]` gates around `SWAP_CONSTRAINTS` are commented out, so the constraints apply in every build, tests included. Introduced in `1e30c41` ("build production parameters", Oct 2022).

`Initialize` enforces:

- The pool fee account must be owned by `OWNER_KEY`.
- The curve type must be in `VALID_CURVE_TYPES`: ConstantPrice or ConstantProduct. Offset and Stable pools are rejected.
- The fees must meet the constraint fees. The constraint fees are `FEES` and `Initialize` always carries `FEES`, so this check always passes.

`RescueToken` can only be signed by `RESCUE_KEY` (see 4).

The `production` feature is still declared, and `npm run build` passes it, but no code checks it anymore.

### 3. Single-sided deposit and withdraw are disabled

`DepositSingleTokenTypeExactAmountIn` and `WithdrawSingleTokenTypeExactAmountOut` return `Ok(())` and move no tokens, unless the program is built with the `localhost` feature ([processor.rs](program/src/processor.rs)). Introduced in `1c48582` and `903e6bb` (Nov 2022). Clients calling them get success and nothing happens.

`localhost` was removed from `program/Cargo.toml` in `c83f015` ("dependencies fix", May 2024), when `devnet` and `mainnet` were added, and declared again in Dec 2026. Until then the single-sided implementation couldn't be built and `npm run build:localhost` failed. A `localhost` build:

- Runs the real single-sided implementation.
- Uses the localhost `OWNER_KEY` and `RESCUE_KEY` (the same test key for both).
- Fails to compile if `mainnet`, `devnet` or `production` is also enabled ([lib.rs](program/src/lib.rs)), so it can't end up in a deployable build.

`903e6bb` also changed `SwapCurve::withdraw_single_token_type_exact_out` to add the trade fee to the withdrawn amount instead of subtracting it ("fix single-sided withdrawal drain"). That code only runs when single-sided ops are enabled.

### 4. New `RescueToken` instruction

Lets `RESCUE_KEY` move tokens that were sent by mistake to a token account owned by the swap authority. The pool's token A and token B accounts can never be the source. Without swap constraints there is no rescue key, so rescue is refused. Added in `eaf14f5` and `2fbde63` (Dec 2026).

## Build features

| Feature | Effect |
| --- | --- |
| `mainnet` | Selects the mainnet program ID in [lib.rs](program/src/lib.rs). |
| `devnet` | Selects the devnet program ID. |
| neither | Selects the localhost program ID, the one `tests/saros_swap.keypair.json` deploys to. |
| `production` | Declared, no effect (see 2). |
| `localhost` | Enables single-sided ops and the localhost owner/rescue key (see 3). Use with neither `mainnet` nor `devnet`; combining it with `mainnet`, `devnet` or `production` is a compile error. |

## Building

The program is built as SBPF v3. Once SIMD-0500 is active, a cluster rejects deployments and upgrades of programs built for older bytecode versions, and the Agave 4.5 CLI already refuses to deploy them.

You need:

- `cargo-build-sbf` 4.2 or later. The Solana CLI no longer ships it: install it with `cargo install cargo-build-sbf --locked`. Building it needs the OpenSSL headers (`libssl-dev` on Ubuntu).
- platform-tools v1.58, pinned under `[package.metadata.solana]` in [program/Cargo.toml](program/Cargo.toml). `cargo-build-sbf` downloads it on the first build.

| Command | Builds |
| --- | --- |
| `npm run build` | `production`, localhost program ID |
| `npm run build:localhost` | `localhost`, for `npm test` |
| `cargo build-sbf --manifest-path program/Cargo.toml --arch v3 --features mainnet,production` | Mainnet program ID, for deployment |

Pass `--manifest-path program/Cargo.toml` when you call `cargo build-sbf` yourself. Without it, run from the repository root, it also tries to build the `sim` test helper for SBF, and fails.

To check the output, run `readelf -h target/deploy/saros_swap.so | grep Flags`. An SBPF v3 build prints `Flags: 0x3, CPU Version: 3`.

The program uses the Solana SDK 3.x crates (`solana-program` 6, `spl-token-interface` 2). `spl-math` has no release for them, so the modules the curves use (`checked_ceil_div`, `precise_number`, `uint`) are copied unchanged from `spl-math` 0.1.0 into [program/src/math](program/src/math), with `uint` kept on 0.8 as before. Pool math is unchanged.

## Rust unit tests

The project's main coverage is the TypeScript integration suite (`npm test`). The Rust unit tests come from upstream and had not been updated for the changes above: the test build failed on recent Rust, and once it compiled, 17 of 72 tests failed. They have since been adapted to the program's actual behaviour.

Run them from the repository root:

```
cargo test
```

Expected result: 78 passed, 2 ignored. 7 of these test the math module ported from `spl-math`.

To also run the single-sided tests:

```
cargo test --features localhost
```

Expected result: 79 passed (the two single-sided tests run, and `test_single_sided_ops_disabled` is compiled out).

How the tests were adapted:

- **Fixed fees:** tests that create pools use `Fees::default()` (`FEES`) for their expected amounts. The pack/unpack tests (`pack_fees`, `swap_v1_pack`, `swap_version_pack`, `pack_intialize`) check that fees are written correctly and that unpacking returns `FEES`. `test_initialize` checks that a pool created with custom fees ends up with `FEES`. `constant_product_no_fee` builds zero fees explicitly.
- **Merged swap test:** per-pool fee schedules can't exist, so `test_valid_swap_curves_all_fees` and `test_valid_swap_curves_trade_fee_only` were merged into `test_valid_swap_curves`, which keeps both sets of curve parameters.
- **Constraints:** the shared helper `do_process_instruction` runs without constraints, as upstream does outside production builds, so tests can use any fee-account owner and the Offset curve. `test_production_constraints` checks the real `SWAP_CONSTRAINTS`: wrong fee-account owner rejected, Offset curve rejected, both allowed curves accepted, hardcoded keys valid. Tests for constraint logic pass their own constraints through `do_process_instruction_with_fee_constraints`.
- **Withdrawals:** `test_withdraw` computes expected amounts from the pool state before the withdrawal, as the processor does. `FEES` has no withdraw fee, so the fee-account case mints pool tokens into the fee account before withdrawing from it.
- **Single-sided ops:** `test_deposit_one_exact_in` and `test_withdraw_one_exact_out` are ignored unless `localhost` is enabled. Both use `Fees::default()` (`FEES`). As in `test_withdraw`, the fee-account case of `test_withdraw_one_exact_out` mints pool tokens into the fee account before withdrawing from it. Without `localhost`, `test_single_sided_ops_disabled` checks the current behaviour: both instructions succeed and move no tokens.
- **Compiling on recent Rust:** the crate uses `#![deny(missing_docs)]`, so the `prop_compose!` strategy `total_and_intermediate` in [curve/calculator.rs](program/src/curve/calculator.rs) has a doc comment.

Some tests pin the current behaviour on purpose and will fail if it changes:

| If you change | These tests fail |
| --- | --- |
| Per-pool fees (stop forcing `FEES`) | `pack_fees`, `swap_v1_pack`, `swap_version_pack`, `pack_intialize`, `test_initialize` |
| `SWAP_CONSTRAINTS` (owner, curves, fees, keys) | `test_production_constraints` |
| Re-enable single-sided ops | `test_single_sided_ops_disabled` |
