---
"dw-sdlc": minor
---

Every subcommand that takes `--json` answers exit 2 under `--json` as one document on stdout, `{ error, remedy, performed }`, with no `next`: `gate`, `check`, `primitives`, `pr ship`, `recap`, `sweep`, `worker start`, `worker ls`, `lead start` and `session ls`. `remedy` is `null` where the problem names none. `performed` lists the Actions the call ran before it stopped, and is `[]` where it ran nothing, as in every command but `pr ship`, whose document is the one it printed. A Gate that cannot run keeps its own document and adds the three keys: the first failure, and the Steps and script Checks that ran. Without `--json`, and for a command that has no `--json`, exit 2 stays the one line `dw-sdlc <command>: <problem> — <remedy>`, which `--json` prints on stderr as well. No exit code changes. Each `--help` says what `--json` prints on exit 2.
