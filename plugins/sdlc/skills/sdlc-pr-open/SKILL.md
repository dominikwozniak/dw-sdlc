---
name: sdlc-pr-open
description: Open a pull request, or write or rewrite the body of one, with a title from the repository's commit convention and a body that fills its pull request template, or a fixed shape when it has none. Use it whenever you open a pull request or write, rewrite or rework a pull request body, whoever asked for the pull request, and after a review changes what the body says. It never decides to open a pull request, never merges and never starts /sdlc-pr-ship. A request to merge, to review or to check CI is never this skill.
---

# sdlc-pr-open

Open the pull request for the current branch, or rewrite the body of the one it has. The dev, a Brief
or the repository's rules decide that a pull request is wanted; this skill only does it well. It
merges nothing and does not start `/sdlc-pr-ship`, which comes after.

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

## 1. Read the repository

- The convention: `dw-sdlc config` prints two lines of layers,
  then JSON, on exit 1 too. Read `commit.convention` and `commit.pattern` from that JSON. With neither,
  or no JSON, the repository names no convention: follow the subjects `git log --oneline -10` shows.
  Read `footprint` there too, for the branch name in step 4.
- The template: look for `pull_request_template.md` in `.github/`, the root and `docs/`, in any case,
  and for a `.github/PULL_REQUEST_TEMPLATE/` folder. A folder with several: take the one that fits
  the change, else ask. GitHub applies a template only in the web form, so `--body-file` skips it and
  you fill it yourself.
- `GLOSSARY.md`, when there is one: its words go in the body.
- The base: the repository's default branch (`gh repo view --json defaultBranchRef --jq .defaultBranchRef.name`),
  unless the dev or the Brief names another.
- The Primitives block. Run `git fetch origin <base>`, then:

  ```bash
  dw-sdlc primitives --diff origin/<base>
  ```

  It prints the block between `<!-- primitives:start -->` and `<!-- primitives:end -->`, or nothing:
  what the committed change removes, adds and extends, decided by the script. Take it whole and edit
  nothing. Exit 2 leaves the block out and the run goes on; say why in the answer, one line, from what
  it printed. Never read the catalogue yourself to write it.

## 2. Write the title

The title is the subject the commit convention asks for, since a squash merge turns it into the
commit: `conventional` is `type(scope): subject`, lowercase and imperative; `ticket-key` is
`[KEY-123] type(scope): subject`, the key coming from the branch name or the source. A `commit.pattern`
wins over the preset: the title must match it. When the key is nowhere, ask for it.

## 3. Write the body to a file

Write it to a file outside the repository, in the session's scratchpad directory when the
system prompt names one, else under `mktemp -d`. `gh` reads it with `--body-file`; a heredoc inside
the command is never the way.

**The `Closes` line.** `Closes #<n>` goes first when the work has an issue, and `<n>` is the issue the
implement line of a Brief names: `/implement #<n>`, or `Implement #<n>.` where the repository has no
`/implement`. Never take it from a `Source:` line, which may point
at a parent issue, a spec or another issue the work only reads. With no Brief, `<n>` is the issue the
dev names. An implement line that names no issue, and no issue named, leave the body without the line. A
rewrite keeps the `Closes` line of the body it replaces.

**With a template**, fill every section of it, in its order, and drop a section only when the
template itself says it is optional. The `Closes` line sits above the template's first heading. The
Primitives block goes in the template's Primitives section when it has one, in place of any block
already there; a template with no such section gets it after its description of the change.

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
  rewritten whole from the diff as it stands, the Primitives command run again; never append a
  section, a second block, a changelog or a "review feedback" note. History belongs to git and the
  page timeline.
- It says nothing the diff already says: no list of files, no restated code.
- A change that moves a flow or a sequence gets one small mermaid diagram, as the view of the Summary
  or in the template section that explains the change. Any other change gets none.
- It carries no "Generated with" footer.
- Plain words, short sentences, the terms of `GLOSSARY.md`.

## 4. Push and open

Take the branch name from `git rev-parse --abbrev-ref HEAD`, never `git branch --show-current`: it is
empty on a detached HEAD, which has no pull request to open.

Under `footprint` `local`, a branch named `worktree-<...>`, as Claude Code names a Worker's, never reaches
the remote under that name. Before its first push, while `git rev-parse --abbrev-ref @{u}` names no
`origin/<branch>`, rename it with `git branch -m <new>` and take the name again. `<new>` is
`<KEY>-<n>-<slug>` when the work has a ticket key, from the Brief, its source or the branch, as
`ABC-123-add-export`; else `<slug>`, the slug of the Worker's name `worker-<issue>-<slug>` or `worker-<slug>`.

1. Compare `git rev-parse --abbrev-ref @{u}` with `origin/<branch>`. It fails, or names another
   branch, as it does for a branch cut from `origin/main`, which tracks `origin/main`: run
   `git push -u origin <branch>`, naming the branch, so the push never goes to the base. When the
   upstream is `origin/<branch>` and commits are unpushed, `git push`.
2. Look for a pull request of the branch: `gh pr list --head <branch> --state open --json number,url`.
   `gh pr view` without a number resolves through the upstream, which may be the base's.
3. None: `gh pr create --base <base> --head <branch> --title "<title>" --body-file <file>`, with
   `--draft` when `/sdlc-pr-ship` will carry it, as a Brief's Ship line or the dev says: the Ship script
   marks it ready after its Review, so a repository that skips CI on drafts runs it once, on that head.
4. One exists: `gh pr edit <n> --body-file <file>`, and `--title` only when it breaks the convention.
   Open no second pull request.
5. Stop after the answer below. Do not merge, request a review or start `/sdlc-pr-ship`; the dev or the
   Brief decides that.

## The answer

End with this section, in this order:

1. The outcome in one sentence: the pull request's URL, opened or with its body rewritten.
2. Nothing more: the title and the body are on the pull request.
3. The `Next:` line. The closed list:
   - a pull request opened or rewritten: `/sdlc-pr-ship <n>`, with its number.
