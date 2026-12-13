---
"dw-sdlc": minor
---

The `named-skills` Check fails a skill the agent docs name as `/name` that the repository does not install: no key of `skills-lock.json` and no directory in `.agents/skills` or `.claude/skills`. It reads `docs/agents/issue-tracker.md`, `triage-labels.md` and `domain.md` by default, leaves a plugin's `/plugin:skill` out, and takes `files` and `exempt` options. It is off until `gate.checks` turns it on.
