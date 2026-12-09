---
"dw-sdlc": minor
---

The sdlc plugin gains `doc-refs-report.sh`, a `PostToolUse` hook that reports a doc reference an agent just broke. After a Bash command holding `mv`, `rm`, `rmdir` or `git mv`, or an edit of a `.md` file, it runs the `markdown-refs` and `agents-map` Checks the repository's `gate.checks` turns on and returns each failure as a `file:line: message` line of `additionalContext`. It never blocks, and a green tree, a missing `jq` or `dw-sdlc`, or a repository without `.ai/agentic.config.json` print nothing.
