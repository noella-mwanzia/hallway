# HW-401: Live view and hosted browsers: Browserbase vs self-hosted

Decides open question 2. Written from Browserbase's public pricing page and docs, read on 2026-09-14 (no account, no sign-up). The pages show no "last updated" date. Two figures conflict between the pricing page and the plans doc; both are noted.

## What we need

- A browser per persona, running for up to ~10 minutes, 5–10 at a time.
- A **live view** of each persona's browser in the dashboard (HW-404), updating within about 2 seconds.
- A **recording** to replay later (HW-406). We already write a Playwright trace and a video.
- The **safety guards**: allowlist (including redirects), payment blocking, network throttling, viewport/locale/input constraints.

## Browserbase (public figures)

| Plan | Price | Included | Extra | Concurrent | Retention |
|---|---|---|---|---|---|
| Free | $0 | 1 browser hour | — | 3 | 7 days |
| Developer | $20/mo | 100 browser hours | $0.12/browser hr | 25 | 30 days (pricing page) / 7 days (plans doc): conflict |
| Startup | $99/mo | 500 browser hours | $0.10/browser hr | 100 | 30 days |
| Scale | custom | 500+ hours, usage-based | — | 250+ | 30+ days |

- Max session length: 15 min on Free; 6 hours on paid plans (docs).
- Billed per minute, with a one-minute minimum per session.
- Live view: any running session (`debuggerFullscreenUrl`, an embeddable page where you can watch and interact). Plan-level inclusion isn't stated; the docs describe it for all sessions.
- Recordings: "built-in session recording" (FAQ); plan-level inclusion isn't stated.
- Proxies: Developer 1 GB then $12/GB; Startup 5 GB then $10/GB (we don't need proxies).

## Self-hosted (what we have)

- `LocalPlaywrightSession` on the job host (Trigger.dev with the Playwright build extension in production).
- Live view: **CDP screencast** (`Page.startScreencast`) frames sent to the dashboard over Server-Sent Events. A few hundred lines; JPEG frames at ~1–2 fps, scaled down.
- Recording: Playwright trace + video, already written and stored in R2 (HW-106, HW-302).
- Guards: all of them, including the DNS-level allowlist that also stops redirect escapes (decision 013), because we launch Chromium ourselves.

## Cost for 100 runs a month

Assumptions: 5 personas per run, about 10 minutes of browser time each (live persona runs are dominated by model turns), so **100 × 5 × 10 min ≈ 83 browser hours a month**.

| Option | Monthly cost of browsers |
|---|---|
| Browserbase Developer | **$20** (83 h is inside the 100 included hours; 25 concurrent is plenty) |
| Browserbase Startup | $99 (not needed at this volume) |
| Self-hosted on the job host | **~83 machine-hours** of whatever the host charges. On Trigger.dev that's the per-second compute rate for the machine size we pick (not checked here: the owner should confirm current Trigger.dev machine pricing). Browsers then share machines with the agent loop we run anyway. |

At 1,000 runs a month (~830 browser hours): Browserbase Startup ≈ $99 + 330 × $0.10 = **$132**; self-hosted ≈ 830 machine-hours on the host.

For comparison, the model cost of the same 100 runs is far larger: roughly $0.30–$1.00 per persona → **$150–$500 a month**. Browser hosting is a small share either way.

## Latency and effort

| | Browserbase | Self-hosted |
|---|---|---|
| Live view latency | Their live view; real-time | Screencast frames over SSE; ~0.5–1 s per frame |
| Effort | Done for us (`BrowserbaseSession` spike written: create session over REST, `connectOverCDP`, live-view URL) | Screencast + SSE endpoint + tile UI: about a day (HW-404) |
| Safety guards | Route guard only: **no DNS-level allowlist**, so redirect hops aren't checked (we can't pass Chromium flags) | Full guards (decision 013) |
| Accounts | One more vendor and key | None beyond the job host |

## Decision (018)

**Stay self-hosted for now; live view by CDP screencast over SSE.** The deciding reasons:
1. The allowlist must hold for redirects (a real escape we found and fixed in Phase 1). On Browserbase we can't launch Chromium with our resolver rules, so that guard would weaken.
2. Cost is small either way (≈ $20/month vs ~83 machine-hours at 100 runs/month) next to model spend.
3. No new account or vendor is needed to ship Phase 4.

Revisit when concurrency on the job host becomes a bottleneck (above ~25 parallel browsers), when target apps need stealth or residential proxies, or if Browserbase adds a way to enforce a host allowlist at the network level. The `BrowserbaseSession` spike (`packages/agent/src/browser/browserbase-session.ts`) sits behind the same interface, so switching is a configuration change plus that guard question.
