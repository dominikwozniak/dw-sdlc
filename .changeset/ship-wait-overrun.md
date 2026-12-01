---
"dw-sdlc": patch
---

`dw-sdlc pr ship --wait` no longer exits 2 when its sleep overruns its limit, as a suspended machine's does. The overrun counts as the wait passed: the loop reads the pull request again, and the 40 min limit still holds, read from the clock.
