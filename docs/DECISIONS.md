# Decisions

Short records of choices and why. Newest at the bottom.

## 001: TypeScript everywhere
Playwright's best API is the Node one, and the Anthropic TS SDK checks tool inputs with Zod schemas. One language lets the agent, worker and dashboard share types.

## 002: Accessibility-tree tools before computer use
The agent reads the page as an accessibility tree with element refs and acts through Playwright. That's cheaper, more reliable and easier to debug than pixel-based computer use. Screenshots are used only for visual judgment. Computer use stays available as a fallback for canvas-heavy apps.

## 003: Next.js for the dashboard
It's the most common choice, so it's quick to build the dashboard, report pages and API routes in one app. Not tied to any other project's stack.

## 004: Trigger.dev for background jobs
Persona runs take minutes and fan out, which rules out serverless time limits. Trigger.dev gives long-running tasks, retries, parallelism limits, realtime progress for the UI, and a Playwright build extension. Fallback: BullMQ + Redis on Railway or Fly.

## 005: Local Playwright first, Browserbase later
M1 runs browsers locally. Browserbase (hosted browsers with live view and recordings) gets evaluated at M2/M3 for the live grid. Pricing reports conflict, so check the current plans before committing.

## 006: Postgres (Neon) + Drizzle, R2 for files
The data is relational (runs → personas → steps → issues). R2 is S3-compatible with no download fees, which matters for replays.

## 007: Measure with a planted-bug app from day one
`apps/demo-buggy` has documented bugs, so every prompt, tool or model change can be scored on recall and precision instead of judged by feel.

## 008: Claude's most capable model by default
Effort is set explicitly, the refusal fallback is on, `tool_choice: auto` only, and history is add-only so caching keeps working. Cheaper models only after the test bench shows they hold quality.

## 009: Phase gates and an owner inbox (2026-08-04)
Work runs phase by phase. Each phase ends with an exit review in `docs/reviews/` before it merges to `main`, and everything that needs the owner (live checks, accounts, launch steps) is collected in `docs/owner-inbox.md`.

## 010: No live model calls, no spending, ever, during the build (2026-08-04)
The owner's explicit and most important rule: they will run all live tests themselves. Model behaviour is built and tested against `FakeModel`. The real client only constructs with `HALLWAY_LIVE=1` plus a key, tests block outbound network, and gates that need real model output are "met offline" with the live command queued in the owner inbox. No accounts or paid services are created.

## 011: Local stand-ins for hosted services (2026-08-04)
Docker isn't available and no accounts may be created, so the build uses PGlite instead of Neon, a local file store instead of R2, an in-process job runner instead of Trigger.dev (task files written but not deployed), local Playwright instead of Browserbase, and Auth.js with credentials instead of Clerk. Each sits behind an interface, so moving to the hosted service is a config change.

## 012: Our own agent loop over `ModelClient` (2026-08-17)
The persona loop is a small hand-written tool loop rather than the SDK's tool runner. The same loop then runs against `FakeModel` offline (Rule 1) and `LiveModel` live, and we control prompt order (tools → fixed system prompt → persona → add-only history) for caching, the limits, and redaction. The SDK is still used inside `LiveModel` for the actual call.

## 013: The allowlist is enforced at DNS level in the browser (2026-08-17)
Playwright routes don't see redirect hops, so a route-only guard let a redirect carry a persona to another site. Each session's Chromium now starts with `--host-resolver-rules` that make every host except the allowlisted ones fail to resolve (this covers redirects, workers, sockets and IP literals); the route still blocks first requests, other ports and payment paths, and gives clean results. A hosted browser (HW-401) would need the equivalent (a proxy or the provider's network controls).

## 014: Sign-in for target apps: test credentials per run, optional storageState (2026-08-18)
Open question 4. A run carries test credentials (`RunConfig.credentials`); the agent types them with `fill_credential` without ever seeing the values, and every secret is redacted from prompts, results, logs and transcripts. A saved Playwright `storageState` can start a run already signed in. Revisit if apps with MFA or SSO need a recorded signed-in state per persona.

## 015: Persona model: the default model until Sonnet is proven (provisional, 2026-08-28)
HW-205 needs live numbers, which are the owner's to run. Rule for the decision: run `hallway eval` on the default model, then `hallway eval --persona-model claude-sonnet-5-5` with the same cast and repeats. Switch personas to Sonnet 5.5 if its cast recall and precision are each within 5 points of the default model and the Phase 2 gate still holds; otherwise stay on the default model. The judge keeps the default model either way. Update this entry with the numbers.

## 016: Second test target: Parcelly now, Tally/Folio by the owner (2026-08-31)
Open question 1. Tally and Folio live in their own repos, so a local build isn't part of this one, and public sites would mean pointing personas at domains we don't own. The second target is Parcelly (`apps/parcel-tracker`): a separate, framework-free app with its own 8-issue answer key, written before any tuning, to catch overfitting to demo-buggy. When the owner runs a local Tally or Folio build, add a hand-written key and run `hallway eval --key <key> --url <local url>`; the report shows every target side by side.

## 017: Dashboard styling: plain CSS tokens, no Tailwind/shadcn (2026-09-11)
HW-402 suggested Tailwind + shadcn/ui. The dashboard is a handful of tables, cards and forms; plain CSS with custom properties gives light/dark mode and consistent components without a build plugin or generated component code to maintain. Revisit if the UI grows a design system.

**Update (2026-10-30, owner request):** the owner found the first look underwhelming and pointed to Glovo's app as inspiration, so the tokens now carry a warm, friendly theme in that spirit. Glovo's brand itself (logo, name, illustrations) isn't used. The theme has:
- a sunny yellow brand colour with dark text on it, and a deep green accent;
- big rounded cards with soft shadows, pill buttons and nav (the current page is filled yellow), and tinted status pills;
- heavy rounded headings, a full-bleed yellow hero, and a yellow panel behind the sign-in and sign-up forms.

Still plain CSS. Light-mode text colours were checked at ≥ 4.5:1 contrast.

## 018: Hosted browsers: stay self-hosted; live view by CDP screencast (2026-09-14)
Open question 2 (HW-401, details in `docs/hw-401-browserbase.md`). Browserbase would cost about $20/month at 100 runs, but we couldn't keep the DNS-level allowlist (decision 013) there, and the self-hosted path needs no new vendor. Live view is built on CDP screencast frames sent over SSE. A `BrowserbaseSession` spike sits behind the same interface for later.

## 019: First-party sessions instead of Auth.js (2026-10-21)
HW-601. Auth.js's credentials provider only supports JWT sessions (no server-side revocation) and its v5 is still beta. Hallway's needs are small: email + password, sessions, invites. So: scrypt hashes, random session tokens stored hashed in Postgres, single-use invite links. All behind `currentSession()`, so moving to Clerk or Auth.js (e.g. for SSO) later touches one module and the sign-in pages.
