---
"dw-sdlc": patch
---

`dw-sdlc pr ship` counts no head whose CI was cancelled toward the CI limit. A run a newer push cancels under `cancel-in-progress` is no failure of CI, so two quick pushes before a real failure answer `fix-ci` instead of parking `ci-limit`.
