---
name: sdlc-sweep
description: Remove what finished work leaves behind, with the Sweep, and report what it removed and what it kept. It runs only on the dev's word, when the dev types /sdlc-sweep or says go on a Recap follow-up that names a Sweep. A request in other words, such as "clean up" or "delete the old branches", is never this skill.
argument-hint: "[dry-run]"
---

# sdlc-sweep

Run the Sweep from the main checkout, report it and stop. It acts only on the dev's word: the slash
command, or "go" on a follow-up that names it in a Recap. Without one of those, do not run it:

```bash
dw-sdlc sweep --json
```

Add `--dry-run` only when the dev asked to look first, as `/sdlc-sweep dry-run` or in their words, then
report it as "would remove".

## Every run

<!-- skill-frame:start invoker,next,exit-2,refusal,words -->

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

**Words.** What this skill means by these, for a repository whose glossary does not say:

- **Brief**: the fixed-shape first message a Worker starts from: its goal, a pointer to its source, what it may write and must not do, its proof, and where it reports.
- **Lead**: the session that cuts the dev's work into Briefs, hands each to a Worker and answers the dev for all of them; it writes no code until the dev says otherwise.
- **Worker**: a session that carries one Brief to its end itself, reporting to its Lead when it has one; it starts no other session.
- **Recap**: the fixed-shape session report of `/sdlc-recap`: where the work stands, what happened, whether the session can close, and what comes next. A Worker reports to its Lead with one.
- **Primitive**: the smallest unit of meaning a repository exposes to an agent, such as a module, a hook, a script, a config key or a skill, each listed in its catalogue.
- **Sweep**: the removal, by `/sdlc-sweep`, of what finished work leaves behind and holds nothing to lose: a landed branch, a clean worktree whose work has landed, and the terminal of a Worker the sweeping session started. What could still hold work stays, for the dev to decide.

<!-- skill-frame:end -->

## Read the answer

- Exit 0, nothing kept, and exit 1, something kept, both print one document on stdout: `removed` and
  `kept`, each item with its `kind` (`branch`, `worktree`, `lock` or `terminal`), its `name`, a
  branch, a path or a terminal's address, its `reason`, and for some kept items the dev's `command`; a kept item with none needs
  nothing from the dev.
- Exit 2 in a linked worktree: the way is `/sdlc-sweep` from the main checkout, in place of the
  remedy's command.

## The answer

End with this section, in this order.

**The outcome**, in one sentence: how many items the Sweep removed (or would remove) and how many it kept.

**Report it.** One short table, a row per item, removed first:

| result | kind | item | reason |
| ------ | ---- | ---- | ------ |

`result` is `removed`, `would remove` on a dry run, or `kept`. Under it, one line per kept item that
has a `command`: the item, then the command in a code span, as the dev's to run. With no item at
all, one line: nothing to sweep.

Never run a kept item's command: a forced delete, a forced worktree removal, `git worktree unlock` or
stopping a terminal is the dev's call. Do not run the Sweep again, fix a kept item or clean up beyond
it. Stop after the report.

**Next.** The closed list:

- a kept item with a `command`: the command of the first such item;
- nothing kept, or no kept item with a `command`: no line.
