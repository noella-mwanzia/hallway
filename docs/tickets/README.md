# Tickets

One file per phase. Phase goals and gates are in [../PLAN.md](../PLAN.md).

## Format

```
### HW-<phase><nn> · Title
**Size:** S (≤ ½ day) · M (1–2 days) · L (3+ days, consider splitting)
**Depends on:** ticket IDs, or —
**Status:** todo | doing | done | done (offline) | blocked (owner) | cut

Why this exists, in one or two lines.

**Scope**
- What to build

**Acceptance**
- [ ] Checkable outcomes
```

Update **Status** in place as tickets move along. A phase is done when all of its tickets are done **and** its gate in PLAN.md passes.

## Index

| Phase | File | Tickets |
|---|---|---|
| 0 · Foundations | [phase-0.md](phase-0.md) | HW-001 – HW-007 · **Approved (2026-08-11)**, [review](../reviews/phase-0.md) |
| 1 · One persona, CLI | [phase-1.md](phase-1.md) | HW-101 – HW-109 · **Approved (2026-08-21)**, [review](../reviews/phase-1.md) |
| 2 · Test bench and persona quality | [phase-2.md](phase-2.md) | HW-201 – HW-207 · **Approved (2026-08-31)**, [review](../reviews/phase-2.md) |
| 3 · A cast in parallel | [phase-3.md](phase-3.md) | HW-301 – HW-307 · **Approved (2026-09-09)**, [review](../reviews/phase-3.md) |
| 4 · Dashboard | [phase-4.md](phase-4.md) | HW-401 – HW-408 · **Approved (2026-09-21)**, [review](../reviews/phase-4.md) |
| 5 · In your workflow | [phase-5.md](phase-5.md) | HW-501 – HW-505 · **Approved (2026-10-08)**, [review](../reviews/phase-5.md) |
| 6 · Hardening and launch | [phase-6.md](phase-6.md) | HW-601 – HW-608 · **Approved (2026-10-28)**, [review](../reviews/phase-6.md) |
