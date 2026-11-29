---
"dw-sdlc": minor
---

`dw-sdlc pr open --title <title> --body-file <file> [--draft] [--branch <new>] [--json]` makes the one write a pull request needs. It renames the branch when `--branch` is given, pushes with `-u` to the branch's own name, and creates the pull request or edits the open one; `--draft` applies to a creation only. `details` holds the branch, what was pushed and the pull request (number, url, `created` or `edited`, draft); `next` is the dev's `/sdlc-pr-ship <n>`, and the plain output ends with it. Exit 0 with the answer, 2 when it cannot run, with `performed` listing the rename, push and `gh pr create` that ran before the stop.
