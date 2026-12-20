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

## Build features

| Feature | Effect |
| --- | --- |
| `mainnet` | Selects the mainnet program ID and owner key in [lib.rs](program/src/lib.rs) and [constraints.rs](program/src/constraints.rs), and disables single-sided ops (see 3). |
| no `mainnet` | Selects the non-mainnet program ID and the test owner key. Single-sided ops are enabled. `npm run build` and `npm run build:localhost` both make this build. |
| `production` | Declared, no effect (see 2). |

## Rust unit tests

The project's main coverage is the TypeScript integration suite (`npm test`). The Rust unit tests come from upstream and had not been updated for the changes above: 19 of 75 tests failed. They have since been adapted to the program's actual behaviour.

Run them from the repository root:

```
cargo test
```

Expected result: 77 passed.

To run them as a mainnet build:

```
cargo test --features mainnet
```

Expected result: 76 passed, 2 ignored (the two single-sided tests are ignored, and `test_single_sided_ops_disabled` runs).

How the tests were adapted:

- **Fixed fees:** tests that create pools use `Fees::default()` (`FEES`) for their expected amounts. The pack/unpack tests (`pack_fees`, `swap_v1_pack`, `swap_version_pack`, `pack_intialize`) check that fees are written correctly and that unpacking returns `FEES`. `test_initialize` checks that a pool created with custom fees ends up with `FEES`. `constant_product_no_fee` builds zero fees explicitly.
- **Merged swap test:** per-pool fee schedules can't exist, so `test_valid_swap_curves_all_fees` and `test_valid_swap_curves_trade_fee_only` were merged into `test_valid_swap_curves`, which keeps both sets of curve parameters.
- **Constraints:** the shared helper `do_process_instruction` runs without constraints, as upstream does outside production builds, so tests can use any fee-account owner and the Offset curve. `test_production_constraints` checks the real `SWAP_CONSTRAINTS`: wrong fee-account owner rejected, Offset curve rejected, both allowed curves accepted, hardcoded owner key valid. Tests for constraint logic pass their own constraints through `do_process_instruction_with_fee_constraints`.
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
