# Phase 5: In your workflow

**Gate:** a GitHub Action runs a saved cast against a pull request's preview URL and posts only *new* issues as a pull request comment.

---

### HW-501 · Saved scenarios
**Size:** S · **Depends on:** HW-403 · **Status:** todo

**Scope**
- Save a URL, goal, cast and limits as a named scenario. Re-run with one click or via the API.
- The URL can be a template (`{{preview_url}}`) for CI

**Acceptance**
- [ ] A scenario re-runs from the UI and from the CLI by name

### HW-502 · Issue fingerprinting + regression diff
**Size:** L · **Depends on:** HW-305, HW-501 · **Status:** todo

The hard part of this phase: deciding whether two runs found "the same issue".

**Scope**
- A fingerprint for each merged issue (page/route, element role+name, category, normalized title) plus an LLM tiebreak when it's unclear
- Comparing a run to its baseline labels each issue `new` / `still present` / `fixed`
- Dismissing an issue (won't fix / false positive) persists across runs

**Acceptance**
- [ ] Two runs of buggy mode back to back give ≤ 1 issue falsely labelled `new`
- [ ] Turning one bug off in demo-buggy shows exactly that bug as `fixed`

### HW-503 · API + API keys
**Size:** M · **Depends on:** HW-501 · **Status:** todo

**Scope**
- REST endpoints: start a scenario run, get status, get the comparison
- API keys per workspace, stored hashed

**Acceptance**
- [ ] The CLI and the GitHub Action use only the public API

### HW-504 · GitHub Action
**Size:** M · **Depends on:** HW-502, HW-503 · **Status:** todo

**Scope**
- `hallway/action`: inputs `scenario`, `preview-url`, `fail-on` (severity threshold)
- Posts or updates one pull request comment: new issues with screenshots and a link to the full report
- Works with Vercel preview URLs out of the box

**Acceptance**
- [ ] The gate, demonstrated on demo-buggy's own repo

### HW-505 · Export to GitHub Issues
**Size:** S · **Depends on:** HW-405 · **Status:** done

**Scope**
- From the report page, "Create issue" opens a GitHub issue with steps to reproduce, the screenshot and a replay link. Bulk export of selected issues.

**Acceptance**
- [x] An exported issue has enough detail to reproduce the problem without opening Hallway

**Notes**
- Report page: "Create GitHub issue" on each issue, and checkboxes + "Export selected to GitHub" for bulk export, leading to `/runs/<id>/export?ids=…&repo=owner/name`.
- `src/lib/export.ts` builds each issue: severity, category, who hit it, the merged detail, **where** (page URL), numbered **steps to reproduce** (the first persona's actions up to the moment, from the step log), each persona's own words, the screenshot (signed link, 7 days) and links to the exact replay moment and the full report.
- Export opens GitHub's own prefilled "new issue" page (`/issues/new?title&body`); the person reviews and files it. Hallway never creates issues itself. The full text is also shown to copy; very long bodies are trimmed in the URL only.
- Tests: `apps/web/test/export.test.ts` (2: the body has where, steps, quotes, screenshot, replay link; the URL is GitHub's new-issue page with the right title/body and a length cap); `pages.spec.ts`: single and bulk export from the seeded report, with the repository set in the page.
