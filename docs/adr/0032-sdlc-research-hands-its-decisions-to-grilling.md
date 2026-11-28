---
status: accepted
---

# sdlc-research hands its decisions to grilling

`sdlc-research` used to end with "Open questions", which the dev had to rewrite as decisions before a
grilling. It now ends with the decisions to grill, each a question with its options and no
recommendation, and hands them to `grilling`.

When the dev's message asks for a grilling, the skill loads `grilling` and `domain-modeling` through the
Skill tool and asks the first round itself. Otherwise its last line is `Next: /grilling`, a command the
dev types at the start of the next message, since a mid-message `/grilling` gives permission but runs
nothing.

- **Two skills this repository does not own.** `grilling` and `domain-modeling` are Engineering skills
  pinned in `skills-lock.json`. `sdlc-research` names them and never copies or rewords them, so a
  change upstream reaches the hand-off with the next pin. This extends the Engineering skills as ADR
  0019 settles.
- **Never `grill-with-docs`.** That skill sets `disable-model-invocation`, so the model cannot load it.
  It loads `grilling` and `domain-modeling` itself, and `sdlc-research` does the same in one step.
- **No recommendation in the answer.** `grilling` gives one when it asks the round, where the dev
  answers it. A recommendation written earlier would be answered twice.

It supersedes nothing: ADR 0028 stays accepted, since what `sdlc-research` is and how it fans out do
not change.
