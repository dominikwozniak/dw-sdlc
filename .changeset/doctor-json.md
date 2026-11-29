---
"dw-sdlc": minor
---

`dw-sdlc doctor --json` answers `{ lines, next }`: each line is `{ level, check, text, remedy? }`, and `next` is the dev's step with the remedy of the first FAIL, empty when no line FAILs. A WARN or a FAIL carries its remedy apart from its text, and the plain answer shows it after the text and ends with the steps of `next`. `--help` states `--json`, the answer, each line and the exit codes, including what the `package`, `bin`, `sessions` and `hc` lines mean. Under `--json` exit 2 prints `{ error, remedy, performed }`.
