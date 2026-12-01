---
status: accepted
---

# The review skill posts only its open Findings as threads, and the dev picks what it fixes

`/sdlc-pr-review` is the review skill ADR 0031 leaves room for. Fresh subagents, the lenses, read the
pull request's change. The session checks what they claim, keeps what the change causes and shows one
table: a Sev and a recommendation on every row, `fix`, `decide`, `follow-up` or `drop`. A `crit` row is
only ever `fix` or `decide`, so every open Finding holds the merge. The dev picks what the agent fixes. A
Worker takes every `fix` row and leaves every `decide` row open. Then one `COMMENT` review goes to the
pull request: its body is the table with each row's outcome, and each Finding left open is a review
thread on the changed line that causes it. A row with no changed line to anchor on is not the change's.

On another author's pull request the skill reports and posts only: it edits nothing, pushes nothing and
asks the dev to choose nothing, and every `fix` and `decide` row becomes a thread for the author. A Gate
the fixes turn red is never pushed: the skill fixes what its own fix broke, or backs the row out and
leaves it open with a `Gate:` line and a thread.

The skill runs on the dev's account, as the Ship script does. The Ship script hands the agent only a
thread whose last comment is someone else's (`act address-review`); a thread the viewer wrote last is
`awaiting-reply`, a park for the dev. So a thread the skill posts never reaches the agent through the
Ship script: it holds the merge until the dev answers it. That is the point of it. The agent fixes in
the skill's own run, and a thread is posted only for what the dev still has to decide. Posting the
fixed rows as threads only to resolve them adds noise to the pull request and changes nothing.

The review's body carries a marker naming the head the lenses read. A later run of the skill finds it
and re-checks only the commits since, while the branch still holds that head on the same base; a level or
a reviewer named in the call, a rebase or a moved base asks for a full review again. The command hands the
earlier review's body to the skill, so the skill reads no review of its own. The pull request, not the
conversation, holds what was reviewed, so a re-check works from a fresh session.

A repository names a reviewer of its own in `review.skill`, such as a plugin's review command or its own
review skill. It runs as one more lens from Review level `standard` up and reports to the table; it posts
nothing itself. The key belongs to the review skill: `dw-sdlc pr review` reads it, and the Ship script
reads none of it, so ADR 0031's rule that a `pr.review*` key is invalid stands.

A security pass is no lens of its own. The `crit` Sev and the correctness lens name a security hole, a
secret, a widened permission or a bypassed guard, at no cost beyond the review. A dev who wants the full
pass names `/security-review` as the reviewer.

## Considered Options

- Post every Finding as a thread and let `act address-review` answer it. Rejected: the threads are the
  viewer's own, so the Ship script parks them for the dev and never hands them to the agent.
- Teach the Ship script to hand the agent a thread the viewer opened and nobody answered. Rejected: it
  puts a rule of the review back into the Ship script, which ADR 0031 took out, and a dev's own note on a
  pull request would read as a Finding.
- A Review depth the Ship script reads, or a `pr.reviewCommand` key. Rejected by ADR 0031.

## Consequences

A Finding reaches the Ship script only as an open thread, and only through the dev. The skill never
answers a `decide` thread. A re-check posts no second thread for a row whose thread is open, and
resolves its own thread of a `fix` row it confirms fixed. A pull request the skill reviewed under a Brief parks `awaiting-reply` when
the review left a decision open, and the dev decides on GitHub. A thread anchors on a line the head adds
or changes, since GitHub refuses one off the diff; a Finding in an untouched doc anchors on the changed
line that makes it false. An open thread holds the merge even when a later push makes it outdated: the
Ship script reads every unresolved thread, as GitHub's "require conversation resolution" does.
