---
"dw-sdlc": minor
---

`worker start` and `lead start` refuse by one rule: exit 2 with a remedy outside herdr, in a Worker (a caller whose terminal carries the label `role=worker`) and in a linked worktree. `worker start` used to resolve a linked worktree to its main checkout and start anyway; it refuses there now. `lead start` adds the refusal in a Worker. `session name` keeps its one refusal, outside herdr, so a Worker and a session in a linked worktree can still name themselves.
