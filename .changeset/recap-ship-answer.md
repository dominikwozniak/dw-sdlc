---
"dw-sdlc": patch
---

`dw-sdlc recap` answers a pull request's Action as `dw-sdlc pr ship` does. On the branch behind the head its `next` starts with `git pull --rebase`, on a branch with a commit the pull request lacks it parks `wrong-checkout`, and at done its `next` holds the steps that finish the Landed branch.
