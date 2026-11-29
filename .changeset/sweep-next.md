---
"dw-sdlc": minor
---

`dw-sdlc sweep --json` answers `next` beside `removed` and `kept`: one `{ by: "dev", run: <command> }` per kept item that has a `command`, in item order, and none for an item without one. The plain output ends with the steps, as a line `next — dev: <command> …`, and with no line when `next` is empty. Exit 2 in a linked worktree carries the remedy "run /sdlc-sweep from the main checkout". `--help` states `next` and the exit codes.
