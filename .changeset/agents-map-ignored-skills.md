---
"dw-sdlc": patch
---

The `agents-map` Check counts a skill that `skills-lock.json` records and that sits in `.agents/skills` as held, whether git ignores it or not. A repository that git-ignores what `skills sync` writes keeps the Check on. A lock entry with no directory in `.agents/skills` still fails, and an untracked, unignored skill with no lock entry still fails as unlocked.
