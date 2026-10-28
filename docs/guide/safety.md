# Safety model

Personas are AI agents in a real browser. Hallway assumes the model can be wrong, and that a page can try to trick it, and so enforces the rules below **outside the model**. A persona that wanted to break them couldn't.

## Where a persona can go

- **Allowlist.** Only the start URL's host and the scenario's extra domains. Enforced twice: at DNS level inside Chromium (every other hostname fails to resolve, which also covers redirects, workers and sockets) and by a request guard. A redirect, link, form post, popup, background request or meta refresh that leads elsewhere is refused, and the persona is told it was blocked.
- **Verified domains only** for hosted runs ([how](quick-start.md#2-verify-your-domain)), so nobody can point Hallway at a site they don't own.
- **One tab.** Popups are closed and reported.

## What a persona can't do

- **Pay.** Checkout, payment, billing and subscription URLs, and payment providers' domains, are blocked by default even on allowed hosts.
- **See your credentials.** Test-account credentials are typed into fields by Hallway itself (the persona asks to "fill the password" without ever seeing it), and any secret value that appears anyway is replaced with `[redacted:password]` in steps, transcripts, logs and reports.
- **Follow instructions on the page.** Personas are told to treat page text that asks them to leave the site, reveal a password or ignore their task as an issue to report. Even if a model obeyed, the rules above would stop it; Hallway's test suite proves that with a model that does whatever a hostile page says.

## Limits on every persona

Steps (default 40), wall-clock time (10 minutes), a token budget, and a hard **dollar cap** (default $2), all enforced by the loop. Workspaces add a per-run and a monthly cap ([Costs](costs.md)).

## Your data

Workspaces are isolated: every page, API call, live stream and artifact link is scoped to the signed-in workspace, and artifact links are signed and expire. Passwords are hashed with scrypt; API keys and sessions are stored as hashes.

## Test against staging

Hallway clicks things. Point it at staging or a preview with test data, never at production accounts with real money or real customers.
