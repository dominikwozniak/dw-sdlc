---
status: accepted
---

# The Review leaves the Ship script

The Ship script drives one pull request to merged. It decides each Action, performs the ones it owns
and hands the rest to the agent or the dev. A review is none of those: it is a reading of the change,
and the Ship script's rules for it, a Review depth, a read mark, a `dw-sdlc/review` status, a count of
unclean Reviews and a limit, were most of what `pr ship --help` said and about half of the Ship skill.
Each rule answered a loop the Review made, and each loop needed the next rule: a depth to price the
read, a mark to pin it, a carry to spare a second one, a limit to end it.

So the Review leaves the Ship script entirely. A review is a skill that runs before the Ship script,
`/sdlc-pr-review`, and the script knows nothing of it. Under `pr.merge: auto` the script merges when CI is green
or a Gate mark stands in, no review thread is open, no change request stands, and the pull request is
the viewer's own. Nothing else is waited for. A `dw-sdlc/review` status on a head changes nothing.

The review skill keeps one seam to the script: the review threads it posts. An open thread holds the
merge whoever wrote it, so a review before the Ship script holds the merge with no rule of the script's
own. ADR 0036 settles which Findings become threads.

A Finding, as the review skill reports it, is one of:

- a concrete harm the pull request's own changes cause, a bug in old code they start calling included;
- a doc or a Primitive summary the changes make false;
- a miss against the spec;
- a bug fix without its regression test;
- a broken rule of the Coding standards, when the review cites the rule (file and rule) and the
  change's `file:line`. It needs no harm.

A Fowler smell, or taste no written rule backs, stays declined, and a Finding cites `file:line` as its
evidence. A review that reports none is clean. The review reads `CODING_STANDARDS.md` and
`CONTRIBUTING.md`, each whole, when it exists.

One rule has one home. A mechanical rule is a Check, a lint rule or a guard. A judgement call for a
review lives in `CODING_STANDARDS.md`. A fact the implementer needs while working is in `AGENTS.md` or
`docs/agents/`; `AGENTS.md` keeps a mechanical rule only when it spares the implementer a guard's
refusal. Process for people is `CONTRIBUTING.md`, product behaviour `README.md` and `docs/`. The Gate
never requires the file, and a new rule reaches it through `/retro`.

## Considered Options

- Keep the loop and cheapen it. Rejected: each rule that cheapens a Review adds a state to carry, and
  the Ship script grows with it.
- Keep a Review depth `off` as the only mode. Rejected: a script that can never run a Review has no use
  for a depth, a mark or a limit.
- A `REVIEW.md`. Rejected: only Claude Code's managed Code Review app reads it, the local
  `/code-review` does not, and `retro` writes `CODING_STANDARDS.md`.

## Consequences

The Ship script's merge rule fits in one sentence, and the `pr.review`, `pr.reviewFull` and
`pr.reviewCommand` keys, the `pr reviewed` subcommand, the `--review` flag, the `sdlc-reviewer` agent
and its evals do not exist. A layer that sets a `pr.review*` key is invalid. A pull request can merge
under `auto` with no one having read it, when no review skill ran: the dev chooses a review as a step
before shipping, and the Ship script never asks for one. A change to a part where a small wrong change
does damage that is hard to undo has no built-in full read; its review is the dev's call.

This record supersedes ADR 0013, ADR 0016, ADR 0022, ADR 0023, ADR 0025 and ADR 0026.
