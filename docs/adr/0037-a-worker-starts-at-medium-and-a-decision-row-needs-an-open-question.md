---
status: superseded in part by ADR 0038
---

# A Worker starts at medium effort, and a decision row needs an open question in its source

A Worker's model and effort follow the kind of its Brief, from the one table in `templates/brief.md`,
section Model and effort, and the dev's word wins over any row. The table has nine rows: mechanical work, a
clear spec with a pattern to copy, a clear spec, read-only work, unclear code or a bug whose cause is
unknown, decisions, a grilling, risk and the dev's word.

- **The default effort is `medium`.** `worker.effort` defaults to `medium`, so a clear spec runs on
  `worker.model` at `medium`. Anthropic's guidance for agentic coding on Sonnet 5.5 starts a well-specified
  task at `medium`, and Claude Code starts the 5.5 models there too.
- **A decision row needs an open question.** The decisions and grilling rows take a Brief only when its
  source leaves a question open: a section of open questions, a request for a proposal or for options, or
  an ADR to write. The Brief's reason quotes that question. A `Decisions` section, a spec or a design that
  covers the point makes the Brief a clear spec, whatever its subject.
- **Opus decides at `medium`.** The decisions and grilling rows run `opus` at `medium`: in a grilling the
  dev decides, and Opus 5.5 at `medium` matches Opus 5 at `high`. Unclear code and a bug whose cause is
  unknown run `opus` at `high`, where depth found what the source did not say.
- **Risk is what cannot be undone.** The risk row, `opus` at `xhigh`, takes credentials or a write token,
  payments, and user data no one can restore. A preference the app can ask for again is no risk.
- **Two Reviews at most.** A Worker runs `/code-review` at most twice, at no effort above `medium` when it
  takes one.

## Consequences

Across 154 Workers of one app repository, `opus` at `high` took 49 sessions and 60% of all output tokens.
About half of those routed as "needs a design decision" had a source that already decided the point. On
comparable diffs, `sonnet` at `medium` showed the same gate failures, Review rounds and commits as
`sonnet` at `high`, for about half the output tokens. The same measure, run again after the next Workers,
says whether this table holds.

A Lead that misreads a source as decided now sends a real decision to a clear-spec Worker at `medium`; the
Worker asks the Lead its question, which costs a round trip, not a wrong merge.

Rejected: the Lead judging "needs a decision" from the ticket's subject, which routed drawing, Store shots
and settled screens to `opus` at `high`; `high` as the default, which ran a one-line glossary fix at the
same effort as a feature; and dropping the risk row to `high`, which a CI write token on a bot's pull
request needed.

This supersedes ADR 0027 for the rows and the default; its rule that the dev names a model or an effort for
one ticket stands.
