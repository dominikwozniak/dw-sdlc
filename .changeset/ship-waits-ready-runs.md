---
"dw-sdlc": patch
---

`pr ship` no longer merges a pull request it has just marked ready on the check the draft's run left skipped. Within 120 s of the ready, while every CI check on the head started before the ready and one of them skipped, the head waits as `unverified`, whatever else passed: a run since the ready ends the wait, and its result decides. With no run after the ready by then, the skip reads as any skip.
