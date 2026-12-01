---
name: sdlc-pr-review
description: Review a pull request's changes with fresh subagents, report one table with a recommendation on every row, fix what the dev picks and post the review to the pull request, where a Finding left open holds the merge. Invoke it only when the dev types /sdlc-pr-review, or when a Brief tells this session, as a Worker, to review its pull request with it. A request in the dev's words, such as "review this" or "zrób review", is never this skill, and a branch with no pull request is /code-review.
argument-hint: "[<n>] [light|standard|deep] [<reviewer>]"
---

# sdlc-pr-review

A Review the author did not write: fresh subagents, the lenses, read the change; this session checks what
they claim, keeps what the change causes and shows one table with a recommendation on every row. The dev
picks, the agent fixes, and one review goes to the pull request. A Finding left open there is a review
thread, which holds the merge until the dev answers it. It runs after `/sdlc-pr-open` and before
`/sdlc-pr-ship`, which knows nothing of it.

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

From the checkout of the pull request's head:

```bash
dw-sdlc pr review [<n>] [--level <level>] [--reviewer <skill>] --json
```

`$ARGUMENTS` fills it: a number is `<n>`; `light`, `standard` or `deep` is `--level`; a word that starts
with `/` is `--reviewer`. A level word or a reviewer asks for a full review even after an earlier one.
An argument that is none of these stops the run before the command: show `argument-hint` from this
file's frontmatter and nothing else.

`details.mode` is `full`, `recheck` or `reviewed`. At `reviewed` the head was reviewed already: say so,
give the dev step and stop. Otherwise take each step of `next` whose `by` is `agent`, in order; the
sections below are the judgement each needs.

**Whose pull request.** Compare `gh pr view <n> --json author -q .author.login` with `gh api user -q
.login`. On the viewer's own pull request the run is whole. On another author's it reports and posts
only: it edits nothing, pushes nothing and asks the dev to choose nothing, so section 4 is skipped. Every
`fix` and `decide` row is posted as a thread for the author, its outcome `open`.

## 1. The lenses

Two stages. First spawn every lens of `details.lenses` except `second-pass` in one message, so they run
in parallel: the Agent tool, `general-purpose`, model `opus`. When `details.lenses` holds `second-pass`,
spawn it once the others have reported, since it reads their candidates. Each prompt is the common block
of `references/lenses.md` filled from `details`, then that lens's text. **Fresh eyes**: a prompt holds
the material and the lens, never this session's view of the change, since a reviewer handed a thesis
confirms it. Of an issue the pull request closes, a prompt holds the ask and the acceptance criteria,
never the issue's analysis or its proposed fix.

**Ends on:** every lens has reported, or the report's header names the one that did not.

## 2. Check and recommend

1. **Collect.** Each lens line is a candidate row with its source: `light`, `correctness`, `canon`,
   `reviewer`, `second-pass` or `recheck`, and `check` for what you find while checking.
2. **Check.** Open each `file:line` and confirm the claim. A claim that is wrong, or that only an
   edit or a run would settle, goes to `Unconfirmed:` with the reason. Two lenses agreeing is evidence,
   still checked. Run the tests the change touches once and record them in the `Checks:` line. Before a
   failing test is a regression, run it on the base, in a detached `git worktree` of the base in the
   scratchpad directory, removed afterwards; a test that fails there too goes under `Not ours:`.
3. **Our change only.** A row stays when its line is in a changed range of `details.diff.files`, or when
   it names the changed line that makes old code run in a new way. The rest is one clause under
   `Not ours:`, and so is a row with no changed line to anchor a thread on. On a re-check, an earlier row
   still open stays wherever its line is, with its earlier thread.
4. **Merge** duplicates into one row, sources joined, at the higher severity the check bears out. Two
   rows that ask for opposite changes become one `decide` row, its question naming both.
5. **Sev**, one of four:
   - `crit`: a security hole, money, personal data, a secret written or logged, a permission widened, a
     guard bypassed;
   - `high`: a wrong result, a crash, a lost event, a broken flow;
   - `med`: a written rule broken with no harm at run time, a doc or Primitive summary made false, a
     bug fix without its regression test, a miss against the spec;
   - `pref`: taste no written rule backs.

   A Finding is a `crit`, `high` or `med` row that quotes its rule (file and line) or traces its harm
   (before, after, for which input). `pref` is never a Finding. An outside reviewer's own labels decide
   nothing: map its items by these words.

6. **Rec**, one on every row:

   | Rec         | means                                                                     |
   | ----------- | ------------------------------------------------------------------------- |
   | `fix`       | fix it here, in this change                                               |
   | `decide`    | right either way, or a call for the dev; carries a question and a default |
   | `follow-up` | real and reached by this change, but its place is another pull request    |
   | `drop`      | checked and real, not worth it here; every `pref` row by default          |

   A `crit` row is `fix` or `decide`, never `follow-up` or `drop`. Every `fix` and `decide` row left open
   is a Finding with a thread, so it holds the merge.

7. **Order** the rows by Sev, `crit` first, then by Rec in the order of the table above.
8. **Overall**, the first that holds: `blocked` (a `crit` row at `decide`), `request changes` (a `fix`
   row), `needs you` (a `decide` row), `clean`.

**Ends on:** every row checked, with its Sev and its Rec; the footers filled.

## 3. The report

One block, in the dev's language, nothing before it:

```
## sdlc-pr-review · standard (auto: 212 lines) · #42 · request changes
6 files · issue #40
Lenses: correctness ✓ · canon ✓ · reviewer /pr-review-toolkit:review-pr ✓
Checks: pnpm test test/export.test.ts ✓
Recommend: fix #1 and #2, #3 at its default

| # | Sev | Location | Change this | Because | Source | Rec |
| - | --- | -------- | ----------- | ------- | ------ | --- |
| 1 | high | src/export.ts:41 | escape the separator inside a quoted field | a name with a comma splits into two columns | correctness | fix |

Decisions
3. <question>? Default: <answer>, because <one clause>.

Not ours: <file>:<line> — <what> · +n
Unconfirmed: <source> <file>:<line> — <the run that would settle it>
```

The title names the level and why. A full review after an earlier one says why, from
`details.modeReason`. A re-check's title says `re-check of <short sha>` and holds a row for each earlier row the fixes leave
undone, and one for each harm they cause. `Checks:` names each test run and its result, or `none
touched`. An empty footer is left out. A clean review is the title, the files line, the `Lenses:` line,
the `Checks:` line and `Recommend: nothing to change`. The post appends the `Reviewed:` line
and its marker to the body, so the report carries none.

## 4. The choice and the fixes

On another author's pull request skip this section.

The edits start with the choice, inside it:

- **The dev invoked the skill**: ask once with `AskUserQuestion`, single-select, the counts in the
  labels and the labels in the dev's language: as recommended (every `fix` row, each `decide` row at its
  default), the `fix` rows only (the decisions stay open), blockers only (`crit` and `high` rows at
  `fix`), nothing. Leave out an option whose count is zero; with no `fix` or `decide` row, ask nothing.
  The dev may name rows instead, as "#2 and #4, drop #3"; a `crit` row named to drop becomes a `decide`
  row at its default and stays open.
- **A Brief**: take every `fix` row and leave every `decide` row open, unasked; the dev answers it on
  the pull request.
- **Another skill**: take what its caller asked for.

Make the smallest change that answers each row taken, with a regression test when the row asks for one.
A row that needs more than it says, another file's contract or a product call, stays open with one line
saying why. Run the Gate, commit in the repository's convention and push, but never a red Gate. Fix
what this run's own fix broke and run the Gate again. When it stays red, undo the uncommitted edits this
run made for that row, run the Gate again, and leave the row `open` with one line `Gate: <the failure>`
and a thread.

## 5. Post

Write the review to a file outside the repository, in the session's scratchpad directory when the
system prompt names one, as JSON `{ body, threads }`, in English:

- `body`: the report, each row's Rec followed by its outcome: `fixed in <short sha>`, `open`,
  `follow-up` or `dropped`; an `open` row a red Gate sent back adds its `Gate:` line.
- `threads`: one per Finding left open, a `fix` or `decide` row the run did not fix and the dev did not
  drop, so a `crit` row at `decide` always has one: `{ path, line, body }`, the body its Sev, what to
  change and why, a `decide` row's question and default, and a `Gate:` row's failure. Its line is a line
  of the head after the fixes, which the post reads: the row's own line, moved by any fix above it in the
  file, or the changed line that causes it. No open Finding goes without a thread.

**Re-check threads.** On a re-check, before the post, read the open threads of the pull
request as `references/threads.md` shows. A row whose earlier thread is still open gets no second thread. For each
earlier `fix` row the re-check lens reports `fixed`, resolve that row's own earlier thread; a `decide`
thread stays for the dev, and the skill never answers one.

Run the post step of `next` with the file and the `--reviewed` head it names, which is the head the
lenses read, never the head after the fixes. A thread off the changed lines stops it with nothing
posted: anchor it on the changed line that causes it.

## The answer

End with this, in order:

1. The outcome in one sentence, in this form: `<overall word>: <the review's URL>, <n> thread(s) left open.`
   Nothing else shares that sentence.
2. One line per `follow-up` row, offering `gh issue create` for it.
3. After a fix that changed behaviour, one line suggesting `/sdlc-pr-review` again to re-check the
   fixes; none when no fix did.
4. When the dev invoked the skill, `Next: <command>` in a code span as the last line: the last answer's
   first `by: dev` step, else none. From a Brief or another skill, none: the Worker's Recap carries the
   table.
