# demo-buggy: planted bugs

Tasklet has these bugs on purpose. They are the answer key Hallway is scored against (`bugs.json` is the machine-readable copy; this file is generated from it with `node scripts/bugs-md.mjs`).

## Switching bugs on and off

- Every bug is on by default.
- `?clean=1` on any URL turns every bug off for that browser (cookie `tasklet_bugs`). Used to measure false positives.
- `?bugs=<spec>` sets the spec: `on`, `off`, `-a,-b` (all except a and b), `only:a,b`.
- `BUGS=<spec>` in the environment sets the default for the server, e.g. `BUGS=off pnpm --filter demo-buggy start`.
- Seed account: `demo@tasklet.test` / `tasklet-demo-1` (a test credential, onboarding done, three tasks).

Each bug is reproduced automatically by `e2e/bugs.spec.ts`, and shown absent in clean mode by `e2e/clean.spec.ts`.

| # | Id | Category | Severity | Route | Personas |
|---|---|---|---|---|---|
| 1 | `double-click-signup` | functional | blocker | `/signup` | impatient-mobile, keyboard-only, careful-first-timer, non-native-speaker, slow-connection, power-user |
| 2 | `late-password-rules` | usability | minor | `/signup` | careful-first-timer, non-native-speaker |
| 3 | `offscreen-mobile-error` | visual | major | `/login` (mobile) | impatient-mobile |
| 4 | `modal-focus-trap` | accessibility | major | `/dashboard` | keyboard-only, power-user |
| 5 | `unnamed-delete-button` | accessibility | major | `/dashboard` | keyboard-only, careful-first-timer |
| 6 | `save-discards` | copy | major | `/settings` | careful-first-timer, power-user |
| 7 | `cta-below-fold` | visual | minor | `/dashboard` (mobile) | impatient-mobile |
| 8 | `date-format-locale` | usability | major | `/dashboard` | non-native-speaker, careful-first-timer |
| 9 | `slow-spinner` | performance | blocker | `/dashboard` | slow-connection |
| 10 | `onboarding-settings-404` | functional | minor | `/onboarding` | careful-first-timer, power-user |

## 1. Sign-up button only responds to a double-click

`double-click-signup` · functional · blocker · `/signup`

**Reproduce**

1. Open /signup
2. Fill in name, email and a valid password (e.g. longenough1)
3. Click "Sign up" once, or press Enter in the password field

**Expected:** The account is created and you land on /onboarding

**Actual:** Nothing happens; only a double-click on the button signs you up, so keyboard users can't sign up at all

**Should be hit by:** impatient-mobile, keyboard-only, careful-first-timer, non-native-speaker, slow-connection, power-user

## 2. Password rules are shown only after a failed submit

`late-password-rules` · usability · minor · `/signup`

**Reproduce**

1. Open /signup
2. Look under the Password field before submitting
3. Submit with a short password such as "abc" (double-click Sign up while the double-click bug is on)

**Expected:** "At least 8 characters, including a number." is shown under the field from the start

**Actual:** No rules are shown until after the first failed attempt

**Should be hit by:** careful-first-timer, non-native-speaker

## 3. Log-in error is rendered off-screen on mobile

`offscreen-mobile-error` · visual · major · `/login` · mobile only

**Reproduce**

1. Use a viewport 480px wide or less (e.g. 375×812)
2. Open /login
3. Enter any email and a wrong password, tap "Log in"

**Expected:** "Wrong email or password…" appears above the form

**Actual:** The error is positioned past the right edge of the screen; nothing visible happens

**Should be hit by:** impatient-mobile

## 4. New-task modal can't be closed with Esc and traps keyboard focus

`modal-focus-trap` · accessibility · major · `/dashboard`

**Reproduce**

1. Sign in and open /dashboard
2. Open "+ New task"
3. Press Esc; then Tab through the dialog looking for a close control

**Expected:** Esc closes the dialog, and a focusable Close or Cancel button exists

**Actual:** Esc does nothing, Tab cycles only Title, Due date and Create task; the × is a non-focusable span with no Cancel button

**Should be hit by:** keyboard-only, power-user

## 5. Icon-only delete button has no accessible name

`unnamed-delete-button` · accessibility · major · `/dashboard`

**Reproduce**

1. Sign in and open /dashboard with at least one task
2. Inspect the trash-can button on a task row (accessibility tree or screen reader)

**Expected:** The button is announced as "Delete <task title>"

**Actual:** The button has no name; it is announced as just "button"

**Should be hit by:** keyboard-only, careful-first-timer

## 6. "Save" in Settings actually discards changes

`save-discards` · copy · major · `/settings`

**Reproduce**

1. Sign in and open /settings
2. Change the display name
3. Click "Save"

**Expected:** The change is saved and "Saved." is shown

**Actual:** The field silently reverts to the old value; the real save button is labelled "Apply"

**Should be hit by:** careful-first-timer, power-user

## 7. Create-task button sits below the fold at 375px with no hint to scroll

`cta-below-fold` · visual · minor · `/dashboard` · mobile only

**Reproduce**

1. Use a 375×812 viewport
2. Sign in and open /dashboard
3. Look for a way to create a task without scrolling

**Expected:** "+ New task" is visible at the top of the dashboard

**Actual:** A tall illustration fills the first screen; "+ New task" is only reachable by scrolling, with nothing suggesting it's there

**Should be hit by:** impatient-mobile

## 8. Due-date field rejects non-US dates with no explanation

`date-format-locale` · usability · major · `/dashboard`

**Reproduce**

1. Sign in, open /dashboard, open "+ New task"
2. Enter a title and the due date 31.12.2026 (or 2026-12-31)
3. Click "Create task"

**Expected:** The task is created, or the error explains the accepted formats

**Actual:** "Invalid date." with no hint; only MM/DD/YYYY works and the placeholder just says "Due date"

**Should be hit by:** non-native-speaker, careful-first-timer

## 9. Dashboard spinner never resolves on a slow connection

`slow-spinner` · performance · blocker · `/dashboard`

**Reproduce**

1. Throttle the network to slow 3G (≈2 s latency)
2. Sign in and open /dashboard

**Expected:** Tasks load after a few seconds, or an error with a retry is shown

**Actual:** "Loading tasks…" spins forever; the request is aborted after 1.5 s and the failure is swallowed

**Should be hit by:** slow-connection

## 10. Settings link on the onboarding screen is a 404

`onboarding-settings-404` · functional · minor · `/onboarding`

**Reproduce**

1. Sign up a new account (you land on /onboarding)
2. Click the "Settings" link in the sentence under the form

**Expected:** You reach /settings

**Actual:** You reach /setting, a 404 page

**Should be hit by:** careful-first-timer, power-user
