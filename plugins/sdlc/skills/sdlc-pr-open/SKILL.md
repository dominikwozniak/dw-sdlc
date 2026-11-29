---
name: sdlc-pr-open
description: Open a pull request, or write or rewrite the body of one, with a title from the repository's commit convention and a body that fills its pull request template, or a fixed shape when it has none. Use it whenever you open a pull request or write, rewrite or rework a pull request body, whoever asked for the pull request, and after a review changes what the body says. It never decides to open a pull request, never merges and never starts /sdlc-pr-ship. A request to merge, to review or to check CI is never this skill.
---

# sdlc-pr-open

Open the pull request for the current branch, or rewrite the body of the one it has. The dev, a Brief
or the repository's rules decide that a pull request is wanted; this skill only does it well. It
merges nothing and does not start `/sdlc-pr-ship`, which comes after. `pr context` reads what the
title and the body need, `pr open` makes the one write; this skill writes the title and the body between them.

## Every run

<!-- skill-frame:start invoker,next,exit-2,refusal,dev-step,words -->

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

**Exit 2.** A `dw-sdlc` command that exits 2 could not run. Under `--json` it prints
`{ error, remedy, performed }`, where `performed` lists what it ran before it stopped, empty when it ran
nothing; without `--json` it prints one line, the problem and its remedy. Show the error and the remedy,
and what `performed` lists, then stop, unless this skill gives that command's exit 2 a rule of its own.

**A guard's refusal.** A guard is a hook on the tool call: it refuses a command before the command runs,
so the CLI never sees it. A refusal ends the run: show what was refused and the reason the guard gave,
and write no `Next:` line. The way past a refusal is the dev's to choose.

**A dev step.** A step of `next` whose `by` is `dev` is the dev's: print it as it stands, never run it.

**Words.** What this skill means by these, for a repository whose glossary does not say:

- **Brief**: the fixed-shape first message a Worker starts from: its goal, a pointer to its source, what it may write and must not do, its proof, and where it reports.
- **Lead**: the session that cuts the dev's work into Briefs, hands each to a Worker and answers the dev for all of them; it writes no code until the dev says otherwise.
- **Worker**: a session that carries one Brief to its end itself, reporting to its Lead when it has one; it starts no other session.
- **Recap**: the fixed-shape session report of `/sdlc-recap`: where the work stands, what happened, whether the session can close, and what comes next. A Worker reports to its Lead with one.
- **Primitive**: the smallest unit of meaning a repository exposes to an agent, such as a module, a hook, a script, a config key or a skill, each listed in its catalogue.
- **Sweep**: the removal, by `/sdlc-sweep`, of what finished work leaves behind and holds nothing to lose: a landed branch, a clean worktree whose work has landed, and the terminal of a Worker the sweeping session started. What could still hold work stays, for the dev to decide.

<!-- skill-frame:end -->

## Follow `next`

From the repository's root:

```bash
dw-sdlc pr context --json
```

A next step is `run`, an exact command, or `do`, one line to carry out on the answer's `details`. Take
each step whose `by` is `agent`, in order: the title, the body written to a file, then the `run`, with
`<title>` and `<file>` filled in and the flags in brackets kept or dropped by the judgement below. Follow
the answer of that command the same way.

## The judgement

- **The title.** The subject the commit convention of `details.commit` asks for, since a squash merge
  turns it into the commit: `conventional` is `type(scope): subject`, lowercase and imperative;
  `ticket-key` is `[KEY-123] type(scope): subject`, the key coming from the branch name or the source.
  A `pattern` wins over the preset: the title must match it. With neither, follow the subjects
  `git log --oneline -10` shows. When the key is nowhere, ask for it. A pull request already open in
  `details.pullRequest` keeps its title unless it breaks the convention.
- **The template.** `details.templates` holds each one with its text. One: fill it. Several: take the
  one that fits the change, else ask. None: the fixed shape below. GitHub applies a template only in the
  web form, so `--body-file` skips it and you fill it yourself.
- **`--draft`.** When `/sdlc-pr-ship` will carry the pull request, as a Brief's Ship line or the dev
  says: the Ship script marks it ready after its Review, so a repository that skips CI on drafts runs it
  once, on that head.
- **`--branch <new>`.** Only when `details.branch.rename` holds a candidate: the ticket key before it,
  `VER-412-retry-limit`, when the work has one, from the Brief, its source or the branch; else the
  candidate as it stands.
- **`GLOSSARY.md`**, when there is one: its words go in the body.

## The body

Write it to a file outside the repository, in the session's scratchpad directory when the system prompt
names one, else under `mktemp -d`. `--body-file` reads it; a heredoc inside the command is never the way.

**The `Closes` line.** `Closes #<n>` goes first when the work has an issue, and `<n>` is the issue the
implement line of a Brief names: `/implement #<n>`, or `Implement #<n>.` where the repository has no
`/implement`. Never take it from a `Source:` line, which may point at a parent issue, a spec or another
issue the work only reads. With no Brief, `<n>` is the issue the dev names. An implement line that names
no issue, and no issue named, leave the body without the line. A rewrite keeps the `Closes` line of the
body it replaces, which `gh pr view <n> --json body` shows.

**The Primitives block.** `details.primitives.block`, taken whole with nothing edited, in the template's
Primitives section when it has one, in place of any block already there; a template with no such section
gets it after its description of the change. A `null` block leaves it out, and a `reason` beside it goes
in the answer, one line. Never read the catalogue yourself to write it.

**With a template**, fill every section of it, in its order, and drop a section only when the template
itself says it is optional. The `Closes` line sits above the template's first heading.

**Without a template**, the body has this shape:

1. The `Closes` line, when there is one.
2. Why the change exists, in one to three sentences.
3. The Primitives block, when there is one.
4. `## Summary`: the smallest view that makes the point: a diff sketch, a call tree, a file tree,
   pseudocode. `references/summary-views.md` shows each, and when to pick it.
5. `## Evidence`: a before and an after from a run, such as the failing test and the passing one,
   as output or pseudocode of the test. Run it when no run exists. When the change cannot be run,
   say that in one line; never write output that was not seen.
6. `## Merge Danger`: **Door**, one-way or two-way: two-way when a revert undoes it, one-way when
   it deletes data or cannot be walked back. **Blast Radius** in one word, such as `none`,
   `consumers` or `layout`. Each gets a line only when it needs one.

Whatever the shape:

- The body is a snapshot in the present tense, as if written from scratch. After a review it is
  rewritten whole from the diff as it stands, `pr context` called again; never append a
  section, a second block, a changelog or a "review feedback" note. History belongs to git and the
  page timeline.
- It says nothing the diff already says: no list of files, no restated code.
- A change that moves a flow or a sequence gets one small mermaid diagram, as the view of the Summary
  or in the template section that explains the change. Any other change gets none.
- It carries no "Generated with" footer.
- Plain words, short sentences, the terms of `GLOSSARY.md`.

## The answer

End with this section, in this order:

1. The outcome in one sentence: the pull request's URL, opened or with its body rewritten.
2. Nothing more: the title and the body are on the pull request.
3. When the dev invoked the skill, `Next: <command>` in a code span as the last line: the last answer's
   first `by: dev` step, else none. From a Brief or another skill, none: the Worker's Recap carries it.
   Merge nothing, request no review and start no `/sdlc-pr-ship`; the dev or the Brief decides that.
