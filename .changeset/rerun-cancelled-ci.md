---
"dw-sdlc": minor
---

`dw-sdlc pr ship` answers `act rerun-ci` for a check cancelled on the head with no newer push: the agent's step is `gh run rerun` for its run, and `fix-ci` lists only the checks that failed, so the agent is no longer sent to read the empty log of a cancelled job. It reruns a run once: cancelled again on the rerun parks `ci-stuck`, and beside a failing check or at the CI limit no rerun rides.
