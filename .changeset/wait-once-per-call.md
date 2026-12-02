---
"dw-sdlc": patch
---

`dw-sdlc pr ship --wait` runs each script Action at most once in the call, across its polls. A merge or branch update gh accepted while the read does not show it yet goes to the dev, instead of running again on every poll.
