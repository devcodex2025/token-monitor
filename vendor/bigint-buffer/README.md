# Local bigint-buffer compatibility

This independent JavaScript implementation replaces the unpatched native `bigint-buffer` dependency used by Solana buffer-layout-utils. It is not an upstream patched release. The root direct file dependency plus `$bigint-buffer` override ensures npm installs the local package for transitive consumers; a bare transitive file override can create a dangling relative link on npm10.

Four CommonJS/ESM-compatible exports convert unsigned Buffer/Uint8Array values and BigInts in either byte order. The explicit buffer6 dependency also works in browser bundles without a global Buffer. No native binding, install script or unsafe allocation exists. Conversion copies input views and supports lengths beyond the original native implementation's32byte boundary.

Encoding requires a nonnegative bigint that fits a nonnegative integral byte width. Zero bytes encode only0n. Negative values and overflow throw RangeError instead of truncating or exposing uninitialized bytes. Application consumers use fixed unsigned u64/u128/u192/u256 layouts. This boundary change is intentional and tested; no change to payment units, signatures or cryptographic algorithms is involved.

Tests cover byte-order vectors, offsets, empty buffers, large values, round trips, invalid inputs, CommonJS/ESM imports and actual Solana layouts/payment instruction encoding. Full gate/browser build tests verify packaging and wallet integration. Maintain this package alongside the dependency graph until a reviewed upstream replacement exists. Do not publish it or reintroduce the original native package.

Advisory: https://github.com/advisories/GHSA-3gc7-fjrx-p6mg
