# Personas

A persona is a YAML (or JSON) file validated by the `Persona` schema in `@hallway/shared`. Pass a built-in id (`--persona keyboard-only`) or a path (`--persona ./personas/my-user.yaml`).

```yaml
id: my-user                  # lower-case slug, unique
name: My user                # shown in reports
summary: One line for persona cards.
personality: |               # prose: how this person reads, decides and acts. Goes into the prompt.
  Describe the person, not the app. Never name the bugs you hope they'll find:
  personas must not be tuned to an answer key.
constraints:                 # enforced by the browser, not just described
  viewport: { width: 375, height: 812 }
  isMobile: true             # mobile emulation (touch, mobile viewport rules)
  network: 4g                # unthrottled | 4g | 3g | slow-3g
  locale: en-US              # navigator.language and Accept-Language
  timezone: America/New_York
  inputMode: touch           # mouse | touch | keyboard_only (keyboard_only disables clicking)
frustration:
  maxRetriesPerAction: 1     # retries of the same failing action before giving up on it
  giveUpAfterStepsWithoutProgress: 5
expectedBugs: []             # optional; see below
```

## Expected bug coverage

Which persona *should* find which bug is declared in the **answer key**, not in the persona: each bug in `apps/demo-buggy/bugs.json` lists the persona ids that should hit it (`personas: [...]`). The eval (`hallway eval`) uses that to compute recall per persona. A custom answer key for your own app works the same way. `expectedBugs` on a persona is an optional extra list for keys that don't name personas; the eval merges both.

Built-in cast: `impatient-mobile`, `keyboard-only`, `careful-first-timer`, `non-native-speaker`, `slow-connection`, `power-user`.
