---
"dw-sdlc": minor
---

`dw-sdlc worker resume` clears the verdict of a Worker that a message resumes. When its terminal carries `role=worker` and its `dw-sdlc.verdict` label reads `done` or `park`, the command removes the label and says so in one line. The Worker is then in flight again: the Sweep keeps it with its worktree, and `worker start` counts it, until its next `worker report` sets the label again. A Worker with no verdict, one of `act` or `wait`, and every terminal without `role=worker` are left alone. A refused `hc label` exits 1 and says the label stays. The `sdlc` plugin's `UserPromptSubmit` hook runs the command on every message in a herdr terminal. `worker start` and the Sweep read the ended verdicts from one shared export, `hasEnded`, and their `--help` says when the label clears, as `worker report`'s does.
