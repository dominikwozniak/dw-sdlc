---
"dw-sdlc": minor
---

`dw-sdlc worker line --brief <file> [--ticket #<n>] [--name <name>] [--model <model>] [--effort <effort>] [--json]` builds the line that starts a Worker on a Brief in a new terminal: `cd <main checkout> && <worker.command> --worktree <name> --model <model> --effort <effort> '<the Brief>'`, with the flags always there. The main checkout is the one a linked worktree belongs to; the model and the effort come from `--model` and `--effort`, else the Brief's `Model and effort:` line, else the config's `worker.model` and `worker.effort`. The name is `worker-<n>-<slug>`, the slug the first words of the ticket's title read with `gh`, else `worker-<slug>` from the Brief's file name; `--name` wins. The answer carries the line as `details.line` and as the dev's step in `next`, which the plain output ends with. The name rule and the Brief's model line move into modules `worker start` shares.
