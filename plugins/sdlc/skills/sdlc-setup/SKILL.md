---
name: sdlc-setup
description: Set a repository and this machine up for the sdlc plugin. Safe to repeat.
disable-model-invocation: true
---

# sdlc-setup

Set the repository and this machine up for the sdlc plugin. Each file is written only when its content
would change. From the repository's root, the dry run comes first, and its lines are shown before
anything is written:

```bash
dw-sdlc setup --dry-run --json
```

Pass a flag only for what the argument or the dev's words name (`/sdlc-setup ticket-key` names a commit
convention), the same on every call; `dw-sdlc setup --help` lists them. Never add `--force` on your own:
it overwrites a file nothing brings back.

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

Take each step whose `by` is `agent`, in order, and follow the answer of each command the same way. A
`run` is a command to run as it stands; a `do` is one line to carry out. Exit 1 with a `refused` line is an
answer, not a failure: `next` holds what follows. Show the lines of each run.

- **A new dependency.** The `do` step asks the dev, in one message, before anything is written. A yes
  adds `dw-sdlc` to `package.json` and the `gate` key to `.ai/agentic.config.json`, both committed; the
  dry run does not show the key yet. The key turns on the four Checks that judge the tree as it is; every
  other Check stays `false` until the repository adds what it reads. On no, stop and run nothing more.
- **Any other refusal** ends the run, since `next` is empty: show the line and stop.
- **A `by hand` line** names an edit the setup leaves to the dev, such as an `enabledPlugins` entry.
  Show it; never edit `enabledPlugins` yourself.
- **Worktrees.** One run per repository covers its worktrees, wherever they sit, so `.worktreeinclude`
  needs no entry for the local config.
- **The install.** One the release-age gate refuses is shown and ends the run; an exclusion for it is the
  owner's call.
- **The doctor** installs nothing. Run a fix a line names only when the dev asks.
- **The Gate** names in `agents-map` what the agent map lacks, such as the Gate command or a `CLAUDE.md`
  link to it. Edit `AGENTS.md` or `CLAUDE.md` only when the dev asks.
- **`file-size-ratchet`** lets a file over the size limit stay but never grow. To turn it on, once the Gate
  is green, set it to `true` and run `pnpm exec dw-sdlc gate --update-baseline`: it records
  `.ai/file-size-ratchet.baseline.json`, which the repository commits. The refresh runs only when every
  other Check passes.

## The answer

End with this section, in this order:

1. The outcome in one sentence: what the run wrote, or that it wrote nothing, or the `refused` line that
   ended it.
2. The lines of the dry run and the real run, then the output of each follow-up that ran.
3. When the dev invoked the skill, `Next: <command>` in a code span as the last line: the last answer's
   first `by: dev` step, else `pnpm exec dw-sdlc gate --verbose` when the Gate failed, else none.
