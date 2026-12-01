---
"dw-sdlc": minor
---

`dw-sdlc pr review` asks for a full review when the call names a `--reviewer`, as `--level` does, and `modeReason` names it. On a re-check `details.earlierReview` holds the body of the earlier review. `details.diff.command` and `details.diff.files` leave out the lockfiles the level count leaves out. `--post` waits up to 30 s, looking every 3 s, for GitHub to report a head the checkout just pushed, and exits 2 only past that. The `sweep` lens is `second-pass`.
