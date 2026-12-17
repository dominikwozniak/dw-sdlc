---
"dw-sdlc": minor
---

On macOS the Sweep deletes Xcode's DerivedData of each worktree it removes, and the orphans of worktrees already gone under `.claude/worktrees/` of the main checkout. Each item names the workspace and its size; a delete that fails is kept with `rm -rf` as the dev's command and does not change the exit.
