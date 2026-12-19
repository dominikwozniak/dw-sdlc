---
"dw-sdlc": minor
---

On macOS the Sweep deletes the iOS simulators a worktree it removes lists: a Worker appends the udid of each simulator it creates to the file `git rev-parse --git-path dw-sdlc-simulators` names. Each item names the simulator, its worktree and its size; a delete that fails is kept with `xcrun simctl delete` as the dev's command and does not change the exit.
