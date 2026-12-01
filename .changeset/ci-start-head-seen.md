---
"dw-sdlc": patch
---

`dw-sdlc pr ship` counts the 120 s grace for a head with no check from when the head reached GitHub, the latest of its commit time, the pull request's opening and its first check suite, instead of from the commit time alone. A commit made minutes before its push, as after a long Gate, no longer parks `unverified` before GitHub has registered any check.
