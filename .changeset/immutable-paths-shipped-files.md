---
"dw-sdlc": minor
---

`guardrails.immutablePaths` lists globs of files an agent may not edit once they have shipped. A new `block-shipped-edits.sh` guard refuses an `Edit`, `Write`, `MultiEdit` or `NotebookEdit` of a path a glob selects that exists on origin's default branch, and names the file and the way forward: add a new file instead. A new or unshipped file stays editable, Read and Grep are never refused, and with no origin ref the edit passes. The local layer may add globs, never remove them.
