---
"dw-sdlc": minor
---

`dw-sdlc pr ship` on the pull request's branch with commits on top of its head puts `git push` first in `next`, as `git push <remote> HEAD:<branch>` on a branch pushed under another name, instead of parking `wrong-checkout` with a `git switch` to the branch already checked out. A branch diverged from the head, as after a force push, still parks `wrong-checkout`, and its step asks the dev to pick the side that wins. A checkout behind the head by more than the pull request's last 100 commits, or a clone that has not fetched the head, gets `git pull --rebase`, never that park.
