---
"dw-sdlc": minor
---

`dw-sdlc pr ship` answers `fix-ci` before `update-branch` on a red head behind its base, unless `--without-ci` sets CI aside. Updating a red head only ran CI to fail again, and two such updates could reach the CI limit before the agent had one turn to fix it.
