---
"dw-sdlc": patch
---

The `agents-map` Check judges only the skills the repository owns. It skips the entries of `.agents/skills` and `.claude/skills` that git ignores, and the `.gitignore` in `.claude/skills`, so the `pnpm-<package>-<skill>` links pnpm adds from an approved dependency no longer fail the Gate.
