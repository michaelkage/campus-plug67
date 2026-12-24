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

GitHub Pages is hosted below `github.io`, which is a public-suffix boundary. The project subdomain `michaelkage.github.io` cannot be used as a WebAuthn relying-party ID. Therefore passkey registration and authentication must remain unavailable on this hosting origin unless a verified, owned custom domain is configured.

The passkey Edge Function now requires both server-side secrets and fails closed when either is missing:

- `RP_ID`: the hostname of a verified domain controlled by the project owner; hostname only.
- `APP_ORIGIN`: the exact HTTPS origin on which the app is served.

Do not set either value to `campusplug.ng` without proof of ownership and control. Do not try to use `michaelkage.github.io` as `RP_ID`; browsers will reject it. Existing passkeys are scoped to their original relying-party ID and cannot be migrated by changing a URL.

## Paystack

Paystack webhook delivery is independent of the frontend domain. Configure the webhook URL to the deployed Supabase `paystack-webhook` Edge Function endpoint, and verify signature validation, idempotency, and test events separately.

## Release gates

- Confirm GitHub Pages serves the latest main commit at the URL above.
- Confirm Supabase Auth redirects return to the GitHub Pages project path.
- Confirm Edge Function CORS accepts the GitHub Pages origin and rejects unrelated origins.
- Confirm passkey UI reports the feature as unavailable while WebAuthn secrets are unset.
- Enable passkeys only after an owned custom domain and matching WebAuthn configuration are verified.
