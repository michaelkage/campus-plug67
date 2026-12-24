# GitHub Pages production origin and passkey constraints

The public Campus Plug frontend currently lives at:

`https://michaelkage.github.io/campus-plug67/`

Do not use `campusplug.ng` or any other domain unless its ownership and control have been independently confirmed. A domain appearing in old source code, email addresses, or documentation is not proof of ownership.

## Frontend and Supabase Auth

- Build and publish the Vite app with the repository's GitHub Pages base path (`/campus-plug67/`).
- Use `https://michaelkage.github.io/campus-plug67/` as the public app URL for browser redirects that require a full URL.
- In Supabase Auth, configure the Site URL and redirect allowlist to the actual GitHub Pages deployment and the exact callback routes used by this app. Keep localhost entries only for development.
- Keep Edge Function CORS restricted to the GitHub Pages origin (`https://michaelkage.github.io`) plus explicitly configured development/preview origins. Do not add unrelated domains.
- If a future custom domain is introduced, first verify that the project owner controls its DNS and hosting, then update all frontend, Auth, CORS, callback, and share-link configuration together.

## WebAuthn / passkeys

The GitHub Pages hostname `michaelkage.github.io` is itself a registrable domain for WebAuthn purposes. The `github.io` public suffix cannot be used as the RP ID, but the project-specific hostname can. The repository therefore uses `michaelkage.github.io` as its RP ID and `https://michaelkage.github.io` as its exact origin; the `/campus-plug67/` path is not part of either value.

The passkey Edge Function is configured directly for the current GitHub Pages deployment:

- `RP_ID=michaelkage.github.io` — hostname only.
- `APP_ORIGIN=https://michaelkage.github.io` — origin only; no repository path.

Do not set either value to `campusplug.ng`. Existing passkeys are scoped to their original relying-party ID and cannot be migrated by changing a URL.

## Paystack

Paystack webhook delivery is independent of the frontend domain. Configure the webhook URL to the deployed Supabase `paystack-webhook` Edge Function endpoint, and verify signature validation, idempotency, and test events separately.

## Release gates

- Confirm GitHub Pages serves the latest main commit at the URL above.
- Confirm Supabase Auth redirects return to the GitHub Pages project path.
- Confirm Edge Function CORS accepts the GitHub Pages origin and rejects unrelated origins.
- Confirm passkey registration and authentication use the `michaelkage.github.io` RP ID and work from the GitHub Pages project path.
- If a project-owned custom domain is introduced later, update the RP ID, origin, and credential migration plan together.
