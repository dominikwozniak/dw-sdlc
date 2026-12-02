---
"dw-sdlc": patch
---

`dw-sdlc recap` counts only the commits after a merged pull request's head as commits in no pull request. After a squash merge the branch's own commits are not on the base, so they were counted too.
