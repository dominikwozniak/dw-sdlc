---
"dw-sdlc": minor
---

The `agents-map` Check takes `workspaceSkills`, globs of the directories that hold a workspace package's own skills, such as `packages/*/skills/*`. A link in `.claude/skills` that resolves to a directory a glob matches passes with no skill in `.agents/skills` and no entry in `skills-lock.json`. A link that dangles or resolves outside the repository fails with a line of its own, the option set or not.
