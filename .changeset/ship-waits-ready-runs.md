---
"dw-sdlc": patch
---

`pr ship` no longer merges a pull request it has just marked ready on a check the draft's run left skipped. Within 120 s of the ready, each workflow with a skipped check on the head waits as `unverified`, whatever else passed, until a check of its own workflow starts after the ready; that run's result then decides. A skip never ends the wait, however late GitHub records it. Another app's skipped check waits for a check of its own name. A head committed after the ready never ran as a draft and does not wait. With no run of a skipped workflow by the end of the grace, its skip reads as any skip.
