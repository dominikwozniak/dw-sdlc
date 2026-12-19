---
name: sdlc-mac-cleanup
description: Free a Mac's disk and memory after Worker and iOS work - Sweeps, leftover simulators, DerivedData, the pnpm store.
argument-hint: "[workspace folder]"
disable-model-invocation: true
---

# sdlc-mac-cleanup

Free this Mac's disk and memory from what Workers and iOS builds leave behind, across every repository
under one workspace folder: the dev's argument, else `~/workspace`. Measure, show one plan, act on the
dev's go, measure again. Each delete goes through the one tool that judges it: the Sweep for worktrees,
branches, terminals and their DerivedData and simulators; `xcrun simctl delete` for a simulator; `rm -rf`
right under the DerivedData folder; `pnpm store prune`.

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

## 1. Measure

Read the machine, all read-only:

```bash
df -h /System/Volumes/Data; sysctl -n vm.swapusage; memory_pressure | tail -1; uptime; sysctl -n hw.ncpu
xcrun simctl list devices booted | grep -c Booted
du -sh ~/Library/Developer/Xcode/DerivedData ~/Library/Developer/CoreSimulator/Devices "$(pnpm store path)"
```

Done when you can name the problem with its numbers: **disk** (little free space), **memory** (swap near
its total with free memory under about 20% and a load well above the core count), or both.

## 2. Plan

Gather every item, deleting nothing yet:

- **Sweeps.** For each main checkout under the folder that `git worktree list` shows with a linked
  worktree, run from that checkout:

  ```bash
  dw-sdlc sweep --dry-run --json
  ```

  Keep its `removed` as the plan and its `kept` as the report. A worktree whose Worker another session
  started stays with that session, and its Lead sweeps it.

- **Leftover simulators.** From `xcrun simctl list devices --json`, a simulator whose name starts
  `worker-` is **orphan** when no live owner has its stem: no worktree folder on disk under the folder,
  in any repository, and no terminal of `hc ls --json` in herdr. Its stem is the worker number for a name
  like `worker-185-duo`, else the whole name. An orphan used in the last day (the `data` folder of
  `~/Library/Developer/CoreSimulator/Devices/<udid>` changed) is **unclear**: name it and leave it.
  A simulator with another name is the dev's own.

- **Leftover DerivedData.** Each folder right under `~/Library/Developer/Xcode/DerivedData` whose
  `info.plist` WorkspacePath (`plutil -extract WorkspacePath raw <folder>/info.plist`) is an absolute
  path that no longer exists. A folder with no WorkspacePath, as `ModuleCache.noindex`, is Xcode's shared
  cache and stays.

- **The pnpm store**, when pnpm is installed: `pnpm store prune` goes last, since a removed worktree
  frees its files only once the store lets them go.

Done when every repository with a linked worktree has its dry run, and every `worker-` simulator and
every DerivedData folder is in the plan, kept, or the dev's own.

## 3. Show the plan and wait

One table, a row per item to delete, with its size, then the kept items in one line each with why.
Under it, the memory reading when memory is the problem (see [Memory](#memory)). End the turn there,
the `Next:` line asking for the go. Act on the dev's go, on all of the plan or the part the dev names.

## 4. Act on the go

In this order, each step reading its items again first, so work another session started since stays:

1. Each Sweep from its main checkout:

   ```bash
   dw-sdlc sweep --json
   ```

2. Each orphan simulator still listed and still without a live owner:
   `xcrun simctl shutdown <udid>; xcrun simctl delete <udid>`.
3. Each leftover DerivedData folder whose workspace is still gone: `rm -rf <folder>`, for good, since
   the Trash frees no space.
4. `pnpm store prune`.

Then measure again as in step 1.

## Memory

Swap alone means little: macOS keeps old pages there and frees them slowly, so high swap at normal
pressure is the trace of an earlier peak. Booted simulators are the usual cause of real pressure, each
holding about 0.5 to 1 GB with its processes, which is why the plan deletes them first. Name the
biggest consumers and the dev's remedy, and stop nothing yourself:

```bash
top -l 1 -o mem -n 20 -stats pid,command,mem,cmprs
```

The Colima VM (`colima stop` when no local database is needed), an editor and its language servers
(restart it), a dev server or Metro left running (`lsof -a -p <pid> -d cwd` names its folder). Only a
restart empties swap: recommend one when swap stays high after the cleanup and `uptime` shows days.

## The answer

**The outcome**, in one sentence: what was freed, disk and memory.

**Report it.** One table, before and after:

| step | items | result |
| ---- | ----- | ------ |

Under it, what stayed and why: kept Sweep items with their commands as the dev's, unclear simulators,
another session's Workers.

**The dev's next steps**, offered and never run: a restart, unused iOS runtimes
(`xcrun simctl runtime list`), Docker images and build cache (`docker system df`), and the
dependencies of a worktree nobody works in, `git -C <worktree> clean -fdX -- node_modules ios/Pods android/app/build`,
whose `-X` deletes ignored files only.

**Next.** The closed list:

- the plan of step 3, with something to delete: `go`;
- otherwise: no line.
