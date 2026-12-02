---
"dw-sdlc": patch
---

`dw-sdlc recap` answers a pull request's Action as `dw-sdlc pr ship` does. On the branch behind the head its `next` starts with `git pull --rebase`, with commits on top of the head it starts with `git push`, diverged from the head it parks `wrong-checkout`, and at done its `next` holds the steps that finish the Landed branch.
