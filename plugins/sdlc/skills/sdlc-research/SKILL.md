---
name: sdlc-research
description: Fan out independent subagents to research, review or map something, check what they claim and answer in the conversation. Use it only when the dev asks for subagents or independent agents in so many words, such as "research subagents", "research na wielu subagentach", "many independent agents, look thoroughly, do not implement, come back with a summary to grill", "niezależni agenci, sprawdź dokładnie, nie implementuj, wróć z podsumowaniem do grillowania", "an independent subagent as a review" or "review the code (subagents) and come back to me", or types /sdlc-research. It writes no file. A question without a request for subagents, such as "zbadaj X", is never this skill, and a file of findings in the repository is /research.
argument-hint: "[research|review|overview] <question>"
---

# sdlc-research

Fan out independent subagents on one question, check what they claim, and answer in the conversation.
It runs at the start of a prompt or in the middle of a conversation, and takes the plan or the diff
the conversation holds. It writes no file: findings kept in the repository are `/research`, which
stays.

## Every run

<!-- skill-frame:start invoker,next,words -->

**Who invoked the skill.** One of three, read from the conversation, since the CLI cannot see it:

- **The dev**, by the slash command or in their own words: the dev reads the answer and takes the next
  step.
- **A Brief**: its lines bound the run, what it may write, what it must not do and where its questions
  and its Recap go. The Worker's Recap carries what comes next.
- **Another skill**, which called this one for a part of its own run: do that part and hand the answer
  back. The caller owns the turn and what comes next, so start nothing in the background that ends the
  turn.

**The `Next:` line.** Write the `Next:` line only when the dev invoked the skill: `Next: <command>` in a
code span as the last line of the answer, what the dev types next as this skill's own rule picks it, a
command or a word. It is the dev's, never run by this skill. When the rule picks none, write no line.

**Words.** What this skill means by these, for a repository whose glossary does not say:

- **Brief**: the fixed-shape first message a Worker starts from: its goal, a pointer to its source, what it may write and must not do, its proof, and where it reports.
- **Lead**: the session that cuts the dev's work into Briefs, hands each to a Worker and answers the dev for all of them; it writes no code until the dev says otherwise.
- **Worker**: a session that carries one Brief to its end itself, reporting to its Lead when it has one; it starts no other session.
- **Recap**: the fixed-shape session report of `/sdlc-recap`: where the work stands, what happened, whether the session can close, and what comes next. A Worker reports to its Lead with one.
- **Primitive**: the smallest unit of meaning a repository exposes to an agent, such as a module, a hook, a script, a config key or a skill, each listed in its catalogue.
- **Sweep**: the removal, by `/sdlc-sweep`, of what finished work leaves behind and holds nothing to lose: a landed branch, a clean worktree whose work has landed, and the terminal of a Worker the sweeping session started. What could still hold work stays, for the dev to decide.

<!-- skill-frame:end -->

## 1. Pick the mode and the material

A first argument that is exactly `research`, `review` or `overview` names the mode; the rest is the
question. With no mode, pick the one the question fits.

| mode       | the question                                                       | the subagent                                             |
| ---------- | ------------------------------------------------------------------ | -------------------------------------------------------- |
| `research` | outside facts: a library, an API, a standard, how others solved it | reads primary sources: official docs, source code, specs |
| `review`   | is this plan, pull request or code right, and is it worth doing    | judges the material on its own                           |
| `overview` | where does this live in the code, how does it connect, before work | maps the code and cites what it finds                    |

Gather the material the question needs before you spawn: the plan or the decision from this
conversation, the diff as a command (`gh pr diff <n>`, `git diff origin/<base>...HEAD`), the paths of
the files and directories, the links.

## 2. Fan out

Spawn two to four subagents in one message, so they run in parallel. Spawn more only when the dev says
how many. Cut the work so no agent needs another's result: for `research` and `overview` by sub-question
or area of the code, for `review` one agent per lens (correctness, fit to the spec or the plan, risk and
the cost of doing it), each over the whole material.

Set `model` on each agent call, never in this skill's frontmatter: `sonnet` for `research` and
`overview`, `opus` for `review`. Use the `general-purpose` agent type, or `Explore` for `overview`.

Each agent's prompt holds:

- the question, in the dev's words;
- the material and the paths: the plan, the diff command, the files, the links;
- the form of the return: each claim with its `file:line` or its link, and what the agent read apart
  from what it inferred;
- that it changes nothing and writes no file.

A prompt holds the material, never this session's hypothesis, its guess at the answer or its opinion of
the plan, and never another agent's result: an agent handed a thesis tends to confirm it.

## 3. Check what they claim

This session checks every claim that carries the verdict or an answer before it goes in: open the
`file:line`, open the link, run the quick command. A claim you did not check yourself stays in the
answer, marked `unverified`. Where two agents disagree, check that point first and say who was right.
A claim that fails the check is dropped, with a line saying the agent was wrong.

## The answer

Answer in the conversation, in this order, and write no file.

**The verdict**, first, in one or two sentences: the answer to the question, or for `review` whether the
plan, the pull request or the code stands, needs a change or should not go ahead.

**The findings.** One line each, most important first, each with its `file:line` or its link; a claim
this session did not check ends in `unverified`.

**The effort**, only when the question is whether something is worth doing: a size in files and
hours or days, and what it replaces or risks.

**The decisions to grill**, last: what the research leaves for the dev to decide. Each is a question with
its options and carries no recommendation: `grilling` gives one when it asks the round. Leave the section
out when the research settles nothing for the dev to decide. It holds in all three modes.

**The grilling ask.** The dev's message asks for a grilling when it holds `/grilling` as a separate word
with no punctuation attached, or plain words such as "grill", "grilluj" or "przegrilluj". Then, after the
answer, load `grilling` and `domain-modeling` through the Skill tool and ask the first round from the
decisions to grill. When the message asks for a grilling and the research leaves no decision to grill,
say so in one line and load nothing.

**Next.** The closed list:

- an `unverified` finding that decides the verdict: `/sdlc-research <mode> <that claim as a question>`;
- otherwise, decisions to grill and no grilling asked: `/grilling`;
- otherwise: no line.

When the grilling ask loads `grilling`, write no `Next:` line.
