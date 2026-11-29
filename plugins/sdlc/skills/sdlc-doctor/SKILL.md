---
name: sdlc-doctor
description: Check this machine and repository for the sdlc plugin. Read-only.
argument-hint: "[repository path]"
disable-model-invocation: true
---

# sdlc-doctor

Check this machine and the repository for the sdlc plugin, and change nothing. Call it from the
repository's root; with a path in `$ARGUMENTS`, add `--root <path>` to diagnose that repository instead:

```bash
dw-sdlc doctor [--root <path>] --json
```

## Every run

<!-- skill-frame:start invoker,next,exit-2,dev-step,words -->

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

**A dev step.** A step of `next` whose `by` is `dev` is the dev's: print it as it stands, never run it.

**Words.** What this skill means by these, for a repository whose glossary does not say:

- **Brief**: the fixed-shape first message a Worker starts from: its goal, a pointer to its source, what it may write and must not do, its proof, and where it reports.
- **Lead**: the session that cuts the dev's work into Briefs, hands each to a Worker and answers the dev for all of them; it writes no code until the dev says otherwise.
- **Worker**: a session that carries one Brief to its end itself, reporting to its Lead when it has one; it starts no other session.
- **Recap**: the fixed-shape session report of `/sdlc-recap`: where the work stands, what happened, whether the session can close, and what comes next. A Worker reports to its Lead with one.
- **Primitive**: the smallest unit of meaning a repository exposes to an agent, such as a module, a hook, a script, a config key or a skill, each listed in its catalogue.
- **Sweep**: the removal, by `/sdlc-sweep`, of what finished work leaves behind and holds nothing to lose: a landed branch, a clean worktree whose work has landed, and the terminal of a Worker the sweeping session started. What could still hold work stays, for the dev to decide.

<!-- skill-frame:end -->

## Read the answer

Exit 0 and exit 1 both print the document: exit 1 is a FAIL among the `lines`, not a call that could
not run. Take each line as the CLI wrote it, `text` and `remedy` included; the doctor holds the meaning
of every line, so say none of it again.

A remedy is the dev's to run. Run one only when the dev asks for that line's remedy, and run it as it
stands.

## The answer

End with this section, in this order:

1. The outcome in one sentence: how many PASS, WARN and FAIL lines the doctor answered; an INFO line
   counts as none.
2. One table, a row per line in the doctor's order: `level`, `check`, `text`, `remedy`, each as the
   doctor wrote it, `remedy` empty where the line has none.
3. When the dev invoked the skill, `Next: <command>` in a code span as the last line: the `run` of
   `next`'s first `by: dev` step, else none. From a Brief or another skill, print that step in the
   answer, else none: the Worker's Recap carries it.
