---
name: sdlc-references-add
description: Add a Reference to this repository and clone it.
argument-hint: <repository | folder link>
disable-model-invocation: true
---

# sdlc-references-add

A Reference is a repository cloned on this machine under `references/` for an agent to read how a
problem was solved before; it is never tracked. `inspect` reads the repository and answers the draft of
its entry with the facts; this skill makes the judgement calls; `add` lands the entry and clones it.

`$ARGUMENTS` names the repository: a URL `git` can fetch, `owner/repo`, or a link to a folder on
GitHub. Without one, ask for it. From the repository's root:

```bash
dw-sdlc references inspect <repository> --json
```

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

A next step is `run`, an exact command, or `do`, one line to carry out on the answer's `details`. Take
each step whose `by` is `agent`, in order. A step that ends "after a yes" asks the dev and waits for the
answer. A `reason` with an empty `next` is a stop: the run ends there.

The last step of `inspect` runs `references add` with the entry in place of `<entry>`: `details.entry`
with `dir`, `what`, `when`, and the `only` and `skip` the dev accepted. Follow its `next` the same way.

## The judgement

- **`only`**: a sibling holds the same kind of content in another place, `harness/pstack/` beside
  `pstack/`. Propose each with its count.
- **`skip`**: a directory a reader does not come for that holds a large share of the files: another
  project's code copied in (`vendor/`, `third_party/`, `repos/`), committed dependencies, generated
  output or fixtures, an app beside the part. With `only`, propose `skip` only inside its paths,
  counted out of the files they hold. Give each with its count, `repos/`: 4044 of 4298 files. Nothing
  like that: no `skip`.
- **`dir`**: a candidate that is not taken, with the owner's name in front when the name alone says
  little, `mattpocock-skills` for `mattpocock/skills`.
- **`what`**: what the repository is, or with `only` the part the clone holds, in plain words: what it
  does, what it is built with, what in it is worth reading. One sentence says what `skip` leaves out
  and how much, "The clone leaves out `repos/`, where it vendors Effect: 4044 of its 4298 files", or
  what `only` holds of the repository, "The clone holds only `pstack/` and `harness/pstack/`: 387 of its
  1267 files", a `skip` then joining it, "less `pstack/assets/`".
- **`when`**: the tasks an agent opens this clone for, as a phrase; several joined by "or".
- **The licence**: from `details.licences`, the one that covers the clone by its SPDX id and its file:
  the root's, or with none there the one inside `only`, MIT from `pstack/LICENSE`. Different ones at
  the root and an `only` path: name each with the path it covers. None: the repository grants no
  licence. A Reference is read and never copied in, so the licence never stops the run.

## The answer

When the run ends, end with this, in order:

1. The outcome in one sentence: the Reference added under its `dir`, or the `reason` the run stopped.
2. The `dir`, the licence, the ref and its `why`, the `only` and the `skip` with their counts, the
   Sync's line and the files the run changed.
3. When the dev invoked the skill, `Next: <command>` in a code span as the last line: the last answer's
   first `by: dev` step, else none. From a Brief or another skill, none: the Worker's Recap carries it.
