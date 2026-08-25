# Phase 2: Test bench and persona quality

**Gate:** `pnpm hallway eval` scores recall, precision and cost per persona against the answer key. The built-in cast reaches **≥ 60% recall and ≥ 80% precision** on demo-buggy, and the results are logged in `evals/`.

---

### HW-201 · Issue matcher
**Size:** M · **Depends on:** HW-005, HW-106 · **Status:** todo

To score a run, we need to know which reported issue matches which planted bug.

**Scope**
- Matches each reported issue to at most one bug in `bugs.json`, using URL/step location plus an LLM judge. The judge uses structured outputs: `{bug_id | null, confidence, rationale}`.
- A hand-labelled set of about 40 (issue, bug) pairs to check the matcher itself

**Acceptance**
- [ ] The matcher agrees with the hand labels on ≥ 90% of pairs

### HW-202 · `hallway eval` command
**Size:** M · **Depends on:** HW-201 · **Status:** todo

**Scope**
- Runs the cast K times against buggy mode **and** clean mode
- Metrics:
  - recall (bugs found / bugs that *should* be found by each persona)
  - precision (matched issues / all issues, with clean-mode issues counted as false positives)
  - goal success rate
  - cost and time per persona
- Writes `evals/<date>-<label>.md` + `.json`, comparing against the last saved result

**Acceptance**
- [ ] One command produces a report with per-bug hit rates across the K runs

### HW-203 · Persona library v1
**Size:** M · **Depends on:** HW-107 · **Status:** done

**Scope**
- Grow to 6 personas: add `non-native-speaker` (de-DE locale, literal reader), `slow-connection` (3G, low patience for spinners), and `power-user` (hunts for shortcuts and bulk actions, impatient with hand-holding)
- A custom persona format that's documented, including where *expected* bug coverage is declared

**Acceptance**
- [x] Every planted bug is expected by at least one persona

**Notes**
- Added `non-native-speaker` (de-DE, Europe/Berlin, literal reader, writes dates the German way), `slow-connection` (slow 3G, will wait but not without feedback) and `power-user` (1920×1080, fast, expects conventions). Personalities describe the person, never the app's bugs.
- `packages/agent/personas/README.md` documents the persona format, what each constraint does, and where expected coverage is declared: in the answer key (`bugs.json` → each bug's `personas`), with an optional `expectedBugs` on the persona for keys that don't name personas.
- `test/personas.test.ts`: exactly the six built-ins load; every bug in `apps/demo-buggy/bugs.json` is expected by at least one built-in persona and names no unknown persona; the leak check covers the new personas; each persona's constraints are checked in a trace (10 tests).

### HW-204 · Prompt and tool iteration
**Size:** L · **Depends on:** HW-202 · **Status:** todo

The improvement loop: change one thing, run the eval, keep it or revert it.

**Scope**
- Try changes to:
  - the system prompt (issue-reporting bar, "think aloud as the persona")
  - snapshot detail
  - when the agent takes screenshots
  - the frustration rule
  - effort level
- Log every experiment in `evals/` with the change, the score difference, and keep/revert

**Acceptance**
- [ ] The gate numbers are reached, and the winning settings are committed

### HW-205 · Cheaper-model check
**Size:** S · **Depends on:** HW-204 · **Status:** todo

**Scope**
- Run the eval with Sonnet 5.5 on personas (the judge keeps the default model). Compare recall, precision and cost per bug found.
- Record the decision in DECISIONS.md

**Acceptance**
- [ ] A decision with numbers behind it, either way

### HW-206 · Cost guardrails
**Size:** S · **Depends on:** HW-202 · **Status:** todo

**Scope**
- Per-persona and per-run dollar caps that stop the run cleanly
- Eval output warns when cost per persona goes up more than 20% vs. the last result

**Acceptance**
- [ ] A test run with a tiny cap stops cleanly with outcome `blocked: budget`

### HW-207 · Second test target
**Size:** M · **Depends on:** HW-204 · **Status:** todo

Guards against tuning only for demo-buggy. Decides open question 1.

**Scope**
- Pick a second target (a local Tally/Folio build or a public open-source app). Hand-write an answer key of about 8 known issues and run the eval on it.

**Acceptance**
- [ ] Recall on the second target is reported next to demo-buggy in the eval output
