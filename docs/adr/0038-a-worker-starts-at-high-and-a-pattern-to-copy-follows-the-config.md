---
status: accepted
---

# A Worker starts at high effort, and a pattern to copy follows the config

`worker.effort` defaults to `high`, and the pattern-to-copy row of `templates/brief.md`, section Model and
effort, takes `worker.model` and `worker.effort`, as the clear-spec row does. Mechanical work stays on
`sonnet` at `medium`; the rows on `opus` stand as ADR 0037 set them.

Most Briefs are a clear spec or a pattern to copy, so nearly every Worker ran on `sonnet` at `medium`, and
the larger tickets of a work repository came back thinner than the dev wanted. With both rows on the
config, a repository raises them in one place: `.ai/agentic.config.local.json` for one machine, or the
committed `.ai/agentic.config.json` for everyone. The dev's AirHelp repositories set `opus` at `medium`
in their local layer.

## Consequences

ADR 0037 measured `sonnet` at `medium` against `sonnet` at `high` on comparable diffs and found the same
gate failures, Review rounds and commits for about half the output tokens. This default spends those
tokens on the dev's judgement of larger tickets, not on a new measure; the same measure, run on the next
Workers, says whether `high` earns them.

Rejected: raising only the clear-spec row, which left a pattern to copy at `medium` whatever the config
said; and moving mechanical work to `high`, where a bump or a rename gains nothing from depth.

This supersedes ADR 0037 for the default effort and the pattern-to-copy row; its other rows and rules
stand.
