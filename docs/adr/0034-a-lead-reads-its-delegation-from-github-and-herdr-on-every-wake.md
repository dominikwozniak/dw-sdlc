---
status: accepted
---

# A Lead reads its Delegation from GitHub and herdr on every wake

A Lead held its queue in its own context: which tickets it was given, which Worker carries which, which
Workers have ended, and which queued ticket each end frees. A compaction can lose that, and every wake
rebuilt it by hand from `worker ls`, the Recaps and `gh`. The Lead also kept a timer to wake a Worker that
waited, and computed the limit on Workers in flight itself.

`dw-sdlc worker plan` is idempotent, and the Lead calls it at the start and on every wake. It reads the
Delegation from these labels, which herdr holds on terminals:

- `dw-sdlc.tickets` on the Lead's terminal: the tickets and the dev's word on each. The first
  `worker plan <tickets>` sets it, a bare plan reads it back and `worker plan #30` adds one.
- `dw-sdlc.max-workers` on the Lead's terminal: the most Workers in flight. `worker plan --max-workers <n>`
  sets it on the dev's word, and a bare plan reads it. Without it the limit is three.
- `dw-sdlc.ticket` on each Worker's terminal, set by `worker start --ticket`: the ticket it carries.
- `dw-sdlc.verdict` on each Worker's terminal, set by `worker report` from its Recap's first word. A Worker
  has ended at `done` or `park`. A wait line or a question leaves it in flight. The label clears when a
  message resumes the Worker: the `UserPromptSubmit` hook of `sdlc` runs `dw-sdlc worker resume`, which
  removes a `done` or `park` verdict, so the Worker counts in flight again until its next Recap.

The plan joins the labels with each issue's state and `blockedBy`. It answers each ticket's state and the
`next` steps: the starts within the limit, and the reads a blocked or failed Worker needs. `worker start`
counts the Workers in flight itself from the same labels, so the Lead computes no limit. A Worker at a wait
runs `pr ship --wait` in the background and wakes itself, so the Lead keeps no timer.

## Considered Options

- The Lead's context. Rejected: a compaction loses it, and each wake repeats the same reads by hand.
- A file under `.git/dw-sdlc/`. Rejected: it outlives the terminals it describes, so it needs its own
  removal, and it can disagree with what herdr shows.

## Consequences

The Delegation lasts as long as the Lead's terminal, and the Sweep that removes the terminals ends it. A
Lead that calls the plan with nothing new gets the same answer. A Worker started by hand, without
`--ticket`, is invisible to the plan.
