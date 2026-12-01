---
"dw-sdlc": minor
---

`dw-sdlc sweep` counts a branch as Landed when a merged pull request of origin has its tip as head and that pull request's merge commit is on the base. It asks gh only when the local objects show no landing, so a branch squashed after another pull request changed one of its files on the base now goes, with its clean worktree, and the reason names the pull request. When gh is absent, fails or takes more than 10 s, the branch stays.
