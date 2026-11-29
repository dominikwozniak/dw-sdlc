---
status: accepted
---

# A skill follows its command's Next steps; the CLI holds every mechanical one

The skills of `sdlc` and `sdlc-sessions` carried their procedures as prose: which command to run after
which, which flag a state needs, how a name is built, which `Next:` a result gives. The agent re-derived
each from text on every run, and the prose restated `--help` and drifted from the code.

Every command a skill calls answers, under `--json`, with `next`: the Next steps in order, each the
agent's or the dev's, an exact command or one line of judgement on the answer's `details`. A command
the skill loops on also answers a `status`. A skill calls its command, takes the agent's steps, prints
the dev's and keeps only the calls the CLI cannot make. Where a skill's work needs both a read and a
write, two commands split it: `pr context` and `pr open`, as `references inspect` and `add`. Names,
start lines and the config a skill needs come from the command: `lead start <tickets>`, `worker line`.
The plain output ends with the same steps.

## Considered Options

- Keep the procedure in each SKILL.md. Rejected: the agent rebuilds it each run, and the text drifts
  from `--help`.
- One command per skill that performs the whole run. Rejected: the judgement steps, such as a body, a
  Brief or a yes from the dev, sit between the mechanical ones, and a guard must see each command the
  agent runs.

## Consequences

A change to a procedure is a change to the CLI and its tests, not to a SKILL.md. A skill without a
command, such as `sdlc-research`, keeps its prose. The answer shapes become a contract the skills rest on.
