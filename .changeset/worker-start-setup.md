---
"dw-sdlc": minor
---

`dw-sdlc worker start` runs the config's `worktree.setup` in the Worker's worktree before it starts Claude Code, so the skills and tools an install brings exist at the first message. A setup that fails starts no Worker and shows its output. A first message Claude Code refuses as an unknown command is reported as not delivered, by `worker start` and `lead start`.
