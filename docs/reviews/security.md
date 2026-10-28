# Security pass: auth and tenancy (HW-608)

Date: 2026-10-27. Scope: sign-up/sign-in, sessions, invites, API keys, workspace isolation across pages, server actions, the public API, the live stream and artifact links, staff pages, and secrets. Method: read every route, page and server action; check each against the list below; add tests for anything fixed. No external scanner (Rule 1).

## Findings

| # | Finding | Severity | Status |
|---|---|---|---|
| 1 | **No sign-in throttling.** Unlimited password guesses per account. | High | **Fixed.** 10 wrong passwords per email in 15 minutes, then sign-in for that email pauses with a clear message ("Too many wrong passwords… try again in N minutes"); a correct sign-in resets the count. `packages/db/test/security.test.ts`. |
| 2 | **Artifact links signed with a public default secret** when `ARTIFACT_SIGNING_SECRET` is unset, in production too: anyone could forge a link to any screenshot, video or trace. | High | **Fixed.** Development keeps the fixed value; production without the variable uses a random per-process secret (links can't be forged; they stop working after a restart). `storage.test.ts`. Set the variable in production (quick start, "Running it for a team"). |
| 3 | **Open redirect after sign-in.** `next=/\evil.com` passed the "starts with `/`, not `//`" check; browsers treat `/\` like `//`. | Medium | **Fixed.** `safeNext` only accepts paths that start with a single `/` and contain no backslash or whitespace. `e2e/landing.spec.ts`. |
| 4 | Throttling is per process (in memory). With several web instances an attacker gets 10 guesses per instance per window. | Low | Accepted for launch (one instance). Move the counter into Postgres or the edge rate limiter when scaling out (owner inbox, launch items). |
| 5 | Any workspace member (not only owners) can create API keys and add domains. | Low | Accepted: members already start runs. Owners see and revoke every key. Revisit with roles. |

## Checked and fine

- **Passwords:** scrypt with a random 16-byte salt and 64-byte key, compared in constant time. At least 10 characters. Unknown emails still do the hashing work and get the same message, so there's no account enumeration by timing or wording.
- **Sessions:** 32 random bytes in an `httpOnly`, `SameSite=Lax` cookie, `Secure` in production. Only a SHA-256 hash is stored. They expire after 14 days, sign-out deletes the row, and switching workspace checks membership.
- **CSRF:** mutations are Next.js server actions, which check the `Origin` header against the host, plus `SameSite=Lax` cookies. The JSON API uses bearer keys, not cookies.
- **Invites:** random token stored as a hash. They expire after 7 days and are single-use. One works only for the invited email address, and only owners can create one.
- **API keys:** `hw_` plus random bytes, stored as SHA-256 with a display prefix. Revocation is checked on every request, and every query is scoped to the key's workspace.
- **Tenancy:**
  - Every page and action goes through `requireSession()` and passes `workspace.id` to the repository.
  - Run pages, report, issues, replay, export and the live stream use `getRunIn(workspace, id)`, which returns 404 for other workspaces.
  - The API scopes every query to the key's workspace.
  - Covered by `jobs/test/tenancy.test.ts` (db, API) and `e2e/tenancy.spec.ts` (every run page returns 404, the stream returns 404 or 401, a forged artifact link returns 403).
- **Artifact links:** HMAC-SHA256 over key and expiry, compared in constant time and checked for expiry. Keys are validated against path traversal (`checkKey`). R2 uses presigned URLs.
- **Staff pages:** `/admin` requires an email listed in `HALLWAY_ADMIN_EMAILS`. Anyone else gets a 404 and no nav link (tested).
- **Target safety:** hosted runs only visit verified domains. The browser allowlist, payment blocking and credential redaction are covered by the HW-604 suite.
- **Secrets in the repo:** none. The demo account is a documented test credential for local use, and `.env` files are git-ignored.

## Not covered (owner)

A third-party penetration test and dependency audit before taking payments. HTTPS, HSTS and the security headers of whatever hosts the dashboard. Both are listed under launch items in `docs/owner-inbox.md`.
