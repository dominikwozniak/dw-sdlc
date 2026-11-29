---
name: sdlc-recap
description: Tell the dev where this session stands, in one fixed shape, with whether it can be closed. Carrying this work on in a fresh session goes with /handoff. Invoke it only when the dev types /sdlc-recap, or when a Brief tells this session, as a Worker, to end with a Recap. A question in the dev's words, such as "co dalej?", "where are we?" or "can I close this?", gets a plain answer and never this skill.
---

# sdlc-recap

A Recap is for a dev who did not follow this session. They read it instead of asking five questions,
so it stays short, fixed in shape and true.

## Every run

<!-- skill-frame:start invoker,exit-2,refusal,words -->

**Who invoked the skill.** One of three, read from the conversation, since the CLI cannot see it:

- **The dev**, by the slash command or in their own words: the dev reads the answer and takes the next
  step.
- **A Brief**: its lines bound the run, what it may write, what it must not do and where its questions
  and its Recap go. The Worker's Recap carries what comes next.
- **Another skill**, which called this one for a part of its own run: do that part and hand the answer
  back. The caller owns the turn and what comes next, so start nothing in the background that ends the
  turn.

**Exit 2.** A `dw-sdlc` command that exits 2 could not run. Under `--json` it prints
`{ error, remedy, performed }`, where `performed` lists what it ran before it stopped, empty when it ran
nothing; without `--json` it prints one line, the problem and its remedy. Show the error and the remedy,
and what `performed` lists, then stop, unless this skill gives that command's exit 2 a rule of its own.

**A guard's refusal.** A guard is a hook on the tool call: it refuses a command before the command runs,
so the CLI never sees it. A refusal ends the run: show what was refused and the reason the guard gave,
and write no `Next:` line. The way past a refusal is the dev's to choose.

**Words.** What this skill means by these, for a repository whose glossary does not say:

- **Brief**: the fixed-shape first message a Worker starts from: its goal, a pointer to its source, what it may write and must not do, its proof, and where it reports.
- **Lead**: the session that cuts the dev's work into Briefs, hands each to a Worker and answers the dev for all of them; it writes no code until the dev says otherwise.
- **Worker**: a session that carries one Brief to its end itself, reporting to its Lead when it has one; it starts no other session.
- **Recap**: the fixed-shape session report of `/sdlc-recap`: where the work stands, what happened, whether the session can close, and what comes next. A Worker reports to its Lead with one.
- **Primitive**: the smallest unit of meaning a repository exposes to an agent, such as a module, a hook, a script, a config key or a skill, each listed in its catalogue.
- **Sweep**: the removal, by `/sdlc-sweep`, of what finished work leaves behind and holds nothing to lose: a landed branch, a clean worktree whose work has landed, and the terminal of a Worker the sweeping session started. What could still hold work stays, for the dev to decide.

<!-- skill-frame:end -->

## Read the facts first

From the repository, run it with `--pr` once for each pull request the session touched besides the
branch's own:

```bash
dw-sdlc recap --json [--pr <n>]
```

Exit 0 means the session can be closed, 1 that it cannot. Both print a document. Its exit 2 has a rule
of its own, since the Recap goes on: say what it printed in one line, and write the rest of the Recap
without a close line, saying the state of the tree and the pull request is unverified.

The document holds every fact the Recap rests on: `pullRequest` is the branch's own, `pullRequests` each
one you named, with its `state`, `mergedAt` and checks, `sweep` what a Sweep would remove, `candidates`
the issues the next session may start, and `details` the config a Brief needs. Your memory of a pull
request is older than the pull request, so write "merged" or "green" only from these. Word what the
document could not check as unchecked: a `pullRequests` entry with `unread`, a pull request you did not
name, and the branch's own when `askedGh` is false.

## The shape

Write it in the language of the conversation. The words `done`, `act`, `wait` and `park` stay as they
are, and so does the `gh` output you quote.

Write a section only when it has content, in this order. A quiet session gives a short Recap, so a
section or a subheading with nothing under it, or one saying "none", is noise: leave it out. Each section
below opens with its heading, translated; the close line stands alone, with no heading.

The first line is the verdict: one Action word and one sentence, with no heading above it.

- `done`: the session's work is finished and nothing is left to do.
- `act`: the next Action is this session's to take.
- `wait`: something outside the session is running, and the session resumes on it.
- `park`: it stops here until the dev answers or does something.

When the session has a pull request, its `status` under `pullRequest` tells you the verdict for that
work. A merged pull request with open questions is still `park`: the verdict is about the session.

**What happened.** A table of outcomes, one row each, with the link to its pull request or issue. Say
what changed for the dev, never the tool calls or the files: links carry the detail.

| outcome                           | link |
| --------------------------------- | ---- |
| `dw-sdlc recap` answers the close | #222 |

Under the table, one line from `primitives` of the document, which names the Primitives the session's
branch changed, one `<class> <id>` each as the document prints them, such as
`Primitives: extends gate.runner, adds gate.cache`. The ids and classes stay as printed. Write no line
when `primitives` is empty, as it is on the default branch and in a repository with no catalogue.

**Decisions without you.** Each choice the session made alone that the dev might have made differently,
one line each, with why. A routine call no one would question does not belong here.

**Questions.** Numbered, each with your recommended answer, so that the dev can reply in one line:
`1. Keep the old flag? Recommend: drop it, nothing reads it.`

**Waiting on.** What waits on whom: the dev, CI, a reviewer, another session. Each Worker the document
lists under `workers` is one, named with its status.

Then the close line: `close.line` from the document, translated into the conversation's language and
nothing added. Its reasons are facts; do not argue with them or soften them. Under it, one line for each
step of `next` but the Sweep, which is a follow-up below: the dev's command, as the document prints it.

**Follow-ups.** Numbered across "This session" and "A new session", so that "2" names one. Each carries
one recommended disposition, the lightest that closes it:

- `now`: do it here. The default when it fits this session, since small things filed are small things lost.
- `issue`: file it, with a short description here and a Brief as its body. Work that needs a grilling and
  may land as several pull requests is always `issue`.
- `worker`: a session of its own, with a short description here, filed with a Brief as its body and
  handed to a new Lead when it goes out.
- `drop`: not worth doing, and say why.

`sweep` in the document is what a Sweep would remove, counted by `kind`. When it holds a count, list one
follow-up, in "This session", with the disposition `now`: a Sweep, `/sdlc-sweep`, saying what it removes
from those counts, such as "removes 3 branches, 2 worktrees and 1 terminal". A Worker's terminal a Sweep
would stop is what the close line's `workers` reason waits on: say that "go" clears it unless the Sweep
keeps the worktree. When `sweep` is empty, or null in a linked worktree where the Sweep refuses and a
Worker never offers it, list none. When it is `unread`, list none and say in one line that the Sweep could
not be read, with its reason.

End this section with one line telling the dev that "go" carries out every recommendation, and that
"go, but 2 issue" changes one. When a follow-up is `worker`, add that "go" files it and starts one new
Lead for all `worker` follow-ups and the next session together, which carries them to the end; with no
next session, the Lead is named after the first follow-up's ticket, its issue or its Brief file, as the
template's Name rule says. Outside herdr,
where `workers` is null, or in a linked worktree, say instead that "go" hands them its start line.

**Next session.** Write it only when `close.verdict` is `yes`, or your verdict is `done` or `park`, and
`candidates` in the document lists one. Leave it out of a Recap a Brief asked for: a Worker's Lead names
what comes next. `candidates` holds the startable issues, the sub-issues of the issue this session's pull
request closes first. Pick one, since only you know the topic this session worked on, and write three
lines:

- the issue, linked, with its title;
- why it comes next, in one line;
- the start line: `/sdlc-delegate #<n>` in a new Lead session named `lead-<n>-<slug>`, the slug a word or
  two of its title, the whole name 1-32 of `a-z`, `0-9`, `-` and `_`. The `worker` follow-ups' issues
  follow `#<n>` in the same Lead.

End it with one line telling the dev that "go" starts that Lead in a herdr terminal of its own, and that
"go, but #<m>" starts another of `candidates` instead. Outside herdr, where `workers` is null, or in a linked
worktree, say instead that "go" hands them the start line, since the command refuses there.

## Then stop

The Recap changes nothing. Do not commit, push, file an issue or start anything in the same turn: the
dev has not seen it yet. Their "go" carries out every recommended disposition in order, with any change
they named; a question they did not answer stays open. A command the document names, such as deleting a
branch or a step of `next`, stays theirs to run. The Sweep follow-up is the exception: "go" on it runs
`/sdlc-sweep`, which runs the Sweep and reports it.

The new Lead is the other: "go" starts it last, after every follow-up, as the section The new
Lead of `${CLAUDE_PLUGIN_ROOT}/templates/brief.md` says, and one Lead takes every ticket: the next session's
issue first, then the issue each `worker` follow-up was filed as. With neither, start none. Never start it
without the dev's go, and "go, but #<m>" puts #<m> in the next session's place, named the same way. Run,
from the repository, `#<m> ...` the follow-ups' issues:

```bash
dw-sdlc lead start --name lead-<n>-<slug> --prompt "/sdlc-delegate #<n> #<m> ..." --json
```

The Lead routes each Worker by the template. A model or an effort the dev names for one follow-up, as "go,
but 1 on fable", stays in the one Lead, after that ticket: `/sdlc-delegate #<n> #<m>:fable ...`.

An `issue` or a `worker` follow-up goes out as a Brief, written by the rules of the template, so that a
session started from either has one shape. Each is filed with the Brief as its body, the way the template
says for an issue, and a `worker` goes on to the new Lead. The `issue` of work that needs a grilling and may
land as several pull requests is the one exception: its body holds its open questions and no Brief. Where this session cannot start a Lead, a
`worker` goes back to the dev as the start line `dw-sdlc worker line --brief <file> --json` builds from its
Brief written to a file, unfiled: its `next` is the line. The config the template asks for is
`details` of the document.

Under `details.footprint` `local`, "go" files no issue: each `issue` and `worker` follow-up is a Brief
file in `details.briefDir`, written as the template's section Footprint local says. The answer to "go"
gives the path of each `issue`, and the new Lead takes each `worker` by its path, in the place of its
issue. With no next session,
the Lead's `--name` comes from the first `worker`'s Brief file, by the template's Name rule.
