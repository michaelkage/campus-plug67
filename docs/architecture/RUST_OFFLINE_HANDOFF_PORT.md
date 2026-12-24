# Rust Offline Handoff Port Contract

## Source of truth inspected

The implementation was compared against these integration-branch sources:

- `src/lib/offlineHandoff.ts`
- `src/components/meetup/MobileMeetupMode.tsx`
- `src/pages/SafeSwapZone.tsx`
- `src/lib/offlineSync.ts`
- `supabase/migrations/20261110103000_offline_handoff_vouchers.sql`
- `supabase/migrations/20261110134305_offline_handoff_durable_recovery.sql`
- `supabase/migrations/20261111120000_fix_offline_handoff_voucher_expiry.sql`
- `scripts/offline-handoff-voucher-regression.mjs`

## Wire contract

The QR payload is JSON with the following v1 fields:

- `v`: integer version, exactly 1.
- `voucher_id`, `transaction_id`, `buyer_id`, `seller_id`, `safe_zone_id`: UUID strings.
- `token`: 32 random bytes encoded as unpadded base64url; the current browser validator accepts 40–64 ASCII base64url characters.
- `amount`: positive PostgreSQL bigint serialized as a JSON number by the existing browser code.
- `expires_at`: RFC3339 timestamp string.

The buyer's online-fetched commitment binds every field except the bearer token to the server record and binds the token through a lowercase 64-character SHA-256 hex digest. The Rust parser therefore checks version, metadata equality, timestamp syntax, token format and constant-time digest equality.

Unknown JSON properties are ignored for forward compatibility, matching the existing TypeScript validator's property-based checks. Required properties must be present and correctly typed.

## Time and replay semantics

The final migration, `20261111120000_fix_offline_handoff_voucher_expiry.sql`, supersedes the initial 10-minute expiry implementation. It sets a 24-hour absolute voucher expiry. Refreshing the same active token with unchanged transaction binding preserves that original expiry. An expired token must be replaced with fresh cryptographic material. A changed transaction binding invalidates the previous token.

Rust deliberately does not compare expiry against the device clock. The browser implementation also treats the local clock as non-authoritative. PostgreSQL enforces expiry, transaction state, participant identity, amount, safe-zone binding, listing reservation, wallet hold and one-time consumption when the proof is synchronized.

The confirmation RPC locks the transaction before the voucher, checks the SHA-256 token hash, consumes the voucher once and moves the transaction to `release_requested` with a two-hour inspection window. It does not directly release funds. Repeated confirmation after consumption is accepted only for the already-confirmed release/inspection state and returns the existing result.

## Outbox contract

The local receipt payload contains only `transactionId`, `voucherId` and `token`. The dispatcher accepts only rows owned by the current user with kind `offline-handoff-receipt`, validates the row key against the transaction ID, and invokes only `confirm_offline_handoff`. Wallet, payment, escrow release, dispute, payout, chat-send and QR-issuance commands are not replayable offline.

## Rust implementation boundary

`campus-crypto` now contains the token digest and v1 typed ticket verifier. It verifies the ticket against a previously fetched commitment; it does not issue vouchers, decide expiry, perform geofence authorization, replay the outbox, or mutate escrow. Those remain browser/platform adapters and server/database responsibilities until their Rust replacements have parity tests and approved deployment boundaries.

## Acceptance tests still required

- Cross-language browser/Rust ticket fixtures generated from the same canonical JSON.
- Property tests for malformed JSON, missing fields, wrong types, extra fields, version mismatch, token alphabet/length, and every commitment-bound field.
- Golden vectors from actual browser-generated random tokens, not only a deterministic synthetic token.
- Two independently authenticated buyer/seller integration tests against an isolated database.
- Replay tests for first confirmation, duplicate confirmation, expiry, changed amount/participants/zone, listing state changes and wallet hold changes.
- IndexedDB persistence/recovery tests across reload, account switch and transient network failure.
- Benchmark parsing and digest verification on target mobile hardware before selecting optimization claims.
