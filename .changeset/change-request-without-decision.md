---
"dw-sdlc": patch
---

`dw-sdlc pr ship` holds the merge on a change request whatever GitHub's review decision says. Where no review is required GitHub leaves the decision null, and under `REVIEW_REQUIRED` a change request hid behind `awaiting-approval`: an unanswered one is now the agent's `address-review`, an answered one `awaiting-review`.
