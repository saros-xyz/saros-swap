# Fork notes

Saros Swap is a fork of [SPL token-swap](https://github.com/solana-labs/solana-program-library/tree/9acb082dc38172827b3ef2b3ad40759cd17cbf8b/token-swap). This file records the program changes that make it behave differently from upstream, and how the Rust unit tests inherited from upstream were adapted to them. It is not a complete diff against upstream.

## Program changes

### 1. Fees are fixed for every pool

`Fees::unpack_from_slice` ignores the stored bytes and returns `Fees::default()`, which returns `constraints::FEES` instead of zero fees ([curve/fees.rs](program/src/curve/fees.rs), [constraints.rs](program/src/constraints.rs)). Introduced in `87d9c55` ("default fee for pool account", PR #2, Sep 2022).

Current `FEES`:

| Fee | Value |
| --- | --- |
| Trade fee | 2 / 10000 (0.02%) |
| Owner trade fee | 2 / 10000 (0.02%) |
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

- The pool fee account must be owned by `OWNER_KEY`. `OWNER_KEY` is the mainnet owner in `mainnet` builds and a test key otherwise.
- The curve type must be in `VALID_CURVE_TYPES`: ConstantPrice or ConstantProduct. Offset and Stable pools are rejected.
- The fees must meet the constraint fees. The constraint fees are `FEES` and `Initialize` always carries `FEES`, so this check always passes.

`RescueToken` can only be signed by `RESCUE_KEY` (see 5).

The `production` feature is still declared, and `npm run build` passes it, but no code checks it anymore.

### 3. Single-sided deposit and withdraw are disabled in mainnet builds

In a `mainnet` build, `DepositSingleTokenTypeExactAmountIn` and `WithdrawSingleTokenTypeExactAmountOut` return `Ok(())` and move no tokens ([processor.rs](program/src/processor.rs)). Clients calling them get success and nothing happens. Any build without `mainnet`, including `npm run build` (which passes only `production`), runs the real single-sided implementation.

History: `1c48582` and `903e6bb` (Nov 2022) disabled them everywhere except `localhost` builds. `c83f015` ("dependencies fix", May 2024) removed the `localhost` feature from `program/Cargo.toml`, and `d80071b` ("remove devnet and localhost profile", Oct 2025) switched the gate to `mainnet` and removed `devnet`. A localhost build is now just a build without `mainnet`, so `npm run build:localhost` passes no features.

`903e6bb` also changed `SwapCurve::withdraw_single_token_type_exact_out` to add the trade fee to the withdrawn amount instead of subtracting it ("fix single-sided withdrawal drain").

### 4. Swap exact out

`SwapExactOut` is not in upstream (added in `0856191`, PR #10). The trader names the amount out and a maximum amount in, and gets exactly the amount out:

- The constant product curve rounds the net amount in up and leaves the amount out as requested (`constant_product::swap_exact_out`).
- `SwapCurve::swap_exact_out` charges the smallest gross amount that still leaves that net amount after the trade and owner fees, taken from the gross amount as `Swap` takes them (`Fees::pre_trading_fee_amount`). For the same amount out it never charges more than `Swap` would take, and never less.

Before Dec 2026 the curve could pay out more than requested: with 10 source and 1,000,000 destination tokens in the pool, asking for 1 paid out 90,909. The fees were also computed on the net amount and grossed up as `n² / (n − fees(n))`, which with `FEES` charged between 1 token less and 4 more than `Swap`.

### 5. Rescue tokens sent to a pool by mistake

`RescueToken` (instruction tag 8) is not in upstream. It moves tokens out of a token account owned by a pool's swap authority, such as an associated token account someone created for the authority when sending it a token by mistake.

- Only `RESCUE_KEY` can sign it. `RESCUE_KEY` is a separate key in `mainnet` builds and the test owner key otherwise ([constraints.rs](program/src/constraints.rs)). Without swap constraints there is no rescue key, and every rescue is refused.
- The pool's token A and token B accounts are never accepted as the source, so pool liquidity can't be moved. Any other token account the authority owns can be, including one holding the pool's own LP token.
- The authority must own the source account. Being only its delegate is not enough.

### 6. The swap authority never signs for the user

`Swap`, `SwapExactOut`, both deposits and both withdrawals move the user's tokens with `user_token_transfer` and `user_token_burn` ([processor.rs](program/src/processor.rs)). These use `invoke`, so the user transfer authority must sign the transaction itself.

Before Dec 2026 these calls used `invoke_signed` with the swap authority's seeds, as upstream does, and nothing checked that the user transfer authority was not the swap authority. Anyone could pass the swap authority as the user transfer authority and spend tokens of the pool's mints (token A, token B or the LP token) from any account the swap authority owned or was a delegate of. For example, they could swap stray token A sent to the authority, or withdraw against stray LP tokens. The pool's token A and B accounts were never exposed: they can't be the user's account in these instructions. `test_swap_authority_cannot_be_user_transfer_authority` checks all six instructions.

`token_transfer`, which signs with the swap authority's seeds, is now used only for transfers out of the pool's token A and B accounts and for `RescueToken`.

## Build features

| Feature | Effect |
| --- | --- |
| `mainnet` | Selects the mainnet program ID, owner key and rescue key in [lib.rs](program/src/lib.rs) and [constraints.rs](program/src/constraints.rs), and disables single-sided ops (see 3). |
| no `mainnet` | Selects the non-mainnet program ID, and the test owner key as both owner and rescue key. Single-sided ops are enabled. `npm run build` and `npm run build:localhost` both make this build. |
| `production` | Declared, no effect (see 2). |

## Building

The program is built as SBPF v3. Once SIMD-0500 is active, a cluster rejects deployments and upgrades of programs built for older bytecode versions, and the Agave 4.5 CLI already refuses to deploy them.

You need:

- `cargo-build-sbf` 4.2 or later. The Solana CLI no longer ships it: install it with `cargo install cargo-build-sbf --locked`. Building it needs the OpenSSL headers (`libssl-dev` on Ubuntu).
- platform-tools v1.58, pinned under `[package.metadata.solana]` in [program/Cargo.toml](program/Cargo.toml). `cargo-build-sbf` downloads it on the first build.

| Command | Builds |
| --- | --- |
| `npm run build` | `production` (no effect, see 2), non-mainnet program ID |
| `npm run build:localhost` | No features, for `npm test`. Same program as `npm run build`. |
| `cargo build-sbf --manifest-path program/Cargo.toml --arch v3 --features mainnet,production` | Mainnet program ID, for deployment |

Pass `--manifest-path program/Cargo.toml` when you call `cargo build-sbf` yourself. Without it, run from the repository root, it also tries to build the `sim` test helper for SBF, and fails.

To check the output, run `readelf -h target/deploy/saros_swap.so | grep Flags`. An SBPF v3 build prints `Flags: 0x3, CPU Version: 3`.

The program uses the Solana SDK 3.x crates (`solana-program` 6, `spl-token-interface` 2). `spl-math` has no release for them, so the modules the curves use (`checked_ceil_div`, `precise_number`, `uint`) are copied unchanged from `spl-math` 0.1.0 into [program/src/math](program/src/math), with `uint` kept on 0.8 as before. Pool math is unchanged.

The token metadata CPI (`InitializeMetadata`) serializes its `CreateMetadataAccountsV3` arguments with `borsh` 1.x, the version the SDK's `Pubkey` implements. It used `borsh` 0.9 before; the instruction data is byte-for-byte the same.

## Rust unit tests

The project's main coverage is the TypeScript integration suite (`npm test`). The Rust unit tests come from upstream and had not been updated for the changes above: 19 of 75 tests failed. They have since been adapted to the program's actual behaviour.

Run them from the repository root:

```
cargo test
```

Expected result: 87 passed. 7 of these test the math module ported from `spl-math`.

To run them as a mainnet build:

```
cargo test --features mainnet
```

Expected result: 86 passed, 2 ignored (the two single-sided tests are ignored, and `test_single_sided_ops_disabled` runs).

How the tests were adapted:

- **Fixed fees:** tests that create pools use `Fees::default()` (`FEES`) for their expected amounts. The pack/unpack tests (`pack_fees`, `swap_v1_pack`, `swap_version_pack`, `pack_intialize`) check that fees are written correctly and that unpacking returns `FEES`. `test_initialize` checks that a pool created with custom fees ends up with `FEES`. `constant_product_no_fee` builds zero fees explicitly.
- **Merged swap test:** per-pool fee schedules can't exist, so `test_valid_swap_curves_all_fees` and `test_valid_swap_curves_trade_fee_only` were merged into `test_valid_swap_curves`, which keeps both sets of curve parameters.
- **Constraints:** the shared helper `do_process_instruction` runs without constraints, as upstream does outside production builds, so tests can use any fee-account owner and the Offset curve. `test_production_constraints` checks the real `SWAP_CONSTRAINTS`: wrong fee-account owner rejected, Offset curve rejected, both allowed curves accepted, hardcoded owner and rescue keys valid. Tests for constraint logic pass their own constraints through `do_process_instruction_with_fee_constraints`.
- **Withdrawals:** `test_withdraw` computes expected amounts from the pool state before the withdrawal, as the processor does. `FEES` has no withdraw fee, so the fee-account case mints pool tokens into the fee account before withdrawing from it.
- **Single-sided ops:** `test_deposit_one_exact_in` and `test_withdraw_one_exact_out` are ignored when `mainnet` is enabled. Both use `Fees::default()` (`FEES`). As in `test_withdraw`, the fee-account case of `test_withdraw_one_exact_out` mints pool tokens into the fee account before withdrawing from it. With `mainnet`, `test_single_sided_ops_disabled` checks the mainnet behaviour: both instructions succeed and move no tokens.
- **Swap exact out:** `constant_product_exact_out` and `swap_exact_out_doesnt_decrease_value` were failing on program bugs, not on the adaptation: they were fixed in the program (see 4). `swap_exact_out_charges_like_swap` and `pre_trading_fee_amount_is_smallest_gross_amount` check the fixed behaviour.
- **Missing docs:** the `prop_compose!` strategy `total_and_intermediate` in [curve/calculator.rs](program/src/curve/calculator.rs) has a doc comment, which `#![deny(missing_docs)]` requires. That lint is currently commented out in [lib.rs](program/src/lib.rs).

Some tests pin the current behaviour on purpose and will fail if it changes:

| If you change | These tests fail |
| --- | --- |
| Per-pool fees (stop forcing `FEES`) | `pack_fees`, `swap_v1_pack`, `swap_version_pack`, `pack_intialize`, `test_initialize` |
| `SWAP_CONSTRAINTS` (owner, curves, fees) | `test_production_constraints` |
| Re-enable single-sided ops in mainnet builds | `test_single_sided_ops_disabled` (runs only with `--features mainnet`) |
| Exact-out rounding or fee gross-up | `constant_product_exact_out`, `swap_exact_out_charges_like_swap`, `pre_trading_fee_amount_is_smallest_gross_amount` |
