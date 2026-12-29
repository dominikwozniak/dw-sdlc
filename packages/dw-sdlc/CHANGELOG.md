# dw-sdlc

## 0.37.0

### Minor Changes

- d3b122b: `dw-sdlc worker start` runs the config's `worktree.setup` in the Worker's worktree before it starts Claude Code, so the skills and tools an install brings exist at the first message. A setup that fails starts no Worker and shows its output. A first message Claude Code refuses as an unknown command is reported as not delivered, by `worker start` and `lead start`.

## 0.36.1

### Patch Changes

- ab15aaf: `pr open` exits 2 before its first write on the base or a protected branch, so it never pushes local commits to one. It refuses to rename one with `--branch` too.

## 0.36.0

### Minor Changes

- 14aa6c2: A Worker starts at `high` effort when the config names none: `worker.effort` defaults to `high`.

## 0.35.0

### Minor Changes

- 1e53588: On macOS the Sweep deletes the iOS simulators a worktree it removes lists: a Worker appends the udid of each simulator it creates to the file `git rev-parse --git-path dw-sdlc-simulators` names. Each item names the simulator, its worktree and its size; a delete that fails is kept with `xcrun simctl delete` as the dev's command and does not change the exit.

## 0.34.0

### Minor Changes

- 7b27928: On macOS the Sweep deletes Xcode's DerivedData of each worktree it removes, and the orphans of worktrees already gone under `.claude/worktrees/` of the main checkout. Each item names the workspace and its size; a delete that fails is kept with `rm -rf` as the dev's command and does not change the exit.

## 0.33.1

### Patch Changes

- 43da52c: `worker plan` takes a path ending in `.md` as a ticket before its file exists, so a Lead can hand a piece's Brief path at the first call. A key of another tracker, such as `VER-2681`, is refused with a remedy instead of being read as a model name, and a call that names no ticket stops with `no tickets` instead of parking and setting `dw-sdlc.tickets`.

## 0.33.0

### Minor Changes

- e4f04cb: The `named-skills` Check fails a skill the agent docs name as `/name` that the repository does not install: no key of `skills-lock.json` and no directory in `.agents/skills` or `.claude/skills`. It reads `docs/agents/issue-tracker.md`, `triage-labels.md` and `domain.md` by default, leaves a plugin's `/plugin:skill` out, and takes `files` and `exempt` options. It is off until `gate.checks` turns it on.

## 0.32.0

### Minor Changes

- 1e94df5: A Worker starts at `medium` effort when the config names none: `worker.effort` defaults to `medium`.

## 0.31.1

### Patch Changes

- 632d540: The `agents-map` Check counts a skill that `skills-lock.json` records and that sits in `.agents/skills` as held, whether git ignores it or not. A repository that git-ignores what `skills sync` writes keeps the Check on. A lock entry with no directory in `.agents/skills` still fails, and an untracked, unignored skill with no lock entry still fails as unlocked.

## 0.31.0

### Minor Changes

- fdd9bf9: The `agents-map` Check takes `workspaceSkills`, globs of the directories that hold a workspace package's own skills, such as `packages/*/skills/*`. A link in `.claude/skills` that resolves to a directory a glob matches passes with no skill in `.agents/skills` and no entry in `skills-lock.json`. A link that dangles or resolves outside the repository fails with a line of its own, the option set or not.
- 45867df: `guardrails.immutablePaths` lists globs of files an agent may not edit once they have shipped. A new `block-shipped-edits.sh` guard refuses an `Edit`, `Write`, `MultiEdit` or `NotebookEdit` of a path a glob selects that exists on origin's default branch, and names the file and the way forward: add a new file instead. A new or unshipped file stays editable, Read and Grep are never refused, and with no origin ref the edit passes. The local layer may add globs, never remove them.
- e27a94c: A Bash guard refuses a command that never exits on its own when it runs in the foreground — a dev server (`expo start`, `pnpm dev`), a watcher (`vitest --watch`, `tsc -w`, `jest --watch`, `vp test` without `run`), a database studio, an interactive `git rebase -i`, `git add -p` or a `git commit` with no message — and names the command that returns instead. A call with `run_in_background: true` passes. `guardrails.neverEnding` in `.ai/agentic.config.json` adds rows for a repository; the local file may add rows and never drop one the committed file names.
- 0aeb1bd: The sdlc plugin gains `doc-refs-report.sh`, a `PostToolUse` hook that reports a doc reference an agent just broke. After a Bash command holding `mv`, `rm`, `rmdir` or `git mv`, or an edit of a `.md` file, it runs the `markdown-refs` and `agents-map` Checks the repository's `gate.checks` turns on and returns each failure as a `file:line: message` line of `additionalContext`. It never blocks, and a green tree, a missing `jq` or `dw-sdlc`, or a repository without `.ai/agentic.config.json` print nothing.

## 0.30.0

### Minor Changes

- b30c882: `dw-sdlc pr ship` answers `fix-ci` before `update-branch` on a red head behind its base, unless `--without-ci` sets CI aside. Updating a red head only ran CI to fail again, and two such updates could reach the CI limit before the agent had one turn to fix it.
- 79b32bd: `dw-sdlc sweep` counts a branch as Landed when a merged pull request of origin has its tip as head and that pull request's merge commit is on the base. It asks gh only when the local objects show no landing, so a branch squashed after another pull request changed one of its files on the base goes, with its clean worktree, and the reason names the pull request. When gh is absent, fails or takes more than 10 s, the branch stays.
- b30c882: `dw-sdlc pr ship` on the pull request's branch with commits on top of its head puts `git push` first in `next`, as `git push <remote> HEAD:<branch>` on a branch pushed under another name, instead of parking `wrong-checkout` with a `git switch` to the branch already checked out. A branch diverged from the head, as after a force push, still parks `wrong-checkout`, and its step asks the dev to pick the side that wins. A checkout behind the head by more than the pull request's last 100 commits, or a clone that has not fetched the head, gets `git pull --rebase`, never that park.
- b30c882: `dw-sdlc pr ship` answers `act rerun-ci` for a check cancelled on the head with no newer push: the agent's step is `gh run rerun` for its run, and `fix-ci` lists only the checks that failed, so the agent is no longer sent to read the empty log of a cancelled job. It reruns a run once: cancelled again on the rerun parks `ci-stuck`, and beside a failing check or at the CI limit no rerun rides.

### Patch Changes

- b30c882: `dw-sdlc pr ship` counts no head whose CI was cancelled toward the CI limit. A run a newer push cancels under `cancel-in-progress` is no failure of CI, so two quick pushes before a real failure answer `fix-ci` instead of parking `ci-limit`.
- b30c882: `dw-sdlc pr ship` holds no change request of a reviewer who cannot push to the repository, as GitHub's own review decision leaves them out: a drive-by "request changes" on a public repository no longer parks the pull request for good.
- b30c882: `dw-sdlc pr ship` holds the merge on a change request whatever GitHub's review decision says. Where no review is required GitHub leaves the decision null, and under `REVIEW_REQUIRED` a change request hid behind `awaiting-approval`: an unanswered one is now the agent's `address-review`, an answered one `awaiting-review`.
- b30c882: `dw-sdlc pr ship` counts the 120 s grace for a head with no check from when the head reached GitHub, the latest of its commit time, the pull request's opening and its first check suite, instead of from the commit time alone. A commit made minutes before its push, as after a long Gate, no longer parks `unverified` before GitHub has registered any check.
- b30c882: `dw-sdlc pr ship` with no number on a detached HEAD names the pull request to call with, as on a branch with none, instead of sending the dev to check gh auth and the network.
- b30c882: `dw-sdlc pr ship` at done finishes a branch pushed under another name: the local branch whose upstream is the pull request's branch is deleted by its own name, whether the checkout stands on it, on another branch or on a detached HEAD.
- b30c882: `dw-sdlc pr ship` names whose move it is in each park with an empty `next`: `stop`, `ci-stuck`, `awaiting-reply` and `awaiting-approval` now say it in their reason, as `--help` promises.
- b30c882: `dw-sdlc recap` answers a pull request's Action as `dw-sdlc pr ship` does. On the branch behind the head its `next` starts with `git pull --rebase`, with commits on top of the head it starts with `git push`, diverged from the head it parks `wrong-checkout`, and at done its `next` holds the steps that finish the Landed branch.
- b30c882: `dw-sdlc recap` counts only the commits after a merged pull request's head as commits in no pull request. After a squash merge the branch's own commits are not on the base, so they were counted too.
- b30c882: `dw-sdlc pr ship` at done in a linked worktree says in its reason that `/sdlc-sweep` runs from the main checkout, since the Sweep refuses inside the worktree.
- b30c882: `dw-sdlc pr ship --wait` runs each script Action at most once in the call, across its polls. A merge or branch update gh accepted while the read does not show it yet goes to the dev, instead of running again on every poll.

## 0.29.0

### Minor Changes

- 412c0e4: `dw-sdlc doctor --json` answers `{ lines, next }`: each line is `{ level, check, text, remedy? }`, and `next` is the dev's step with the remedy of the first FAIL, empty when no line FAILs. A WARN or a FAIL carries its remedy apart from its text, and the plain answer shows it after the text and ends with the steps of `next`. `--help` states `--json`, the answer, each line and the exit codes, including what the `package`, `bin`, `sessions` and `hc` lines mean. Under `--json` exit 2 prints `{ error, remedy, performed }`.
- 6410a46: `dw-sdlc doctor` has a `bin` line: it WARNs when the `dw-sdlc` first on PATH is not the one in the `sdlc` plugin's `bin/`, such as a global install ahead of it, with the remedy to remove the global one or update it to the plugin's version. It never fails. The `sessions` line no longer compares two copies of the package, since `sdlc-sessions` carries none; it still says whether the plugin is enabled.
- 6617ab3: Every subcommand that takes `--json` answers exit 2 under `--json` as one document on stdout, `{ error, remedy, performed }`, with no `next`: `gate`, `check`, `primitives`, `pr ship`, `recap`, `sweep`, `worker start`, `worker ls`, `lead start` and `session ls`. `remedy` is `null` where the problem names none. `performed` lists what the call ran before it stopped, and is `[]` where it ran nothing. Only `pr ship` and the Gate list entries: the Actions `pr ship` ran, as it printed them before, and `worker start` and `lead start` list the `hc run` when it answered no address, since a terminal may stand. A Gate that cannot run keeps its own document and adds the three keys: the first failure, and the Steps and script Checks that ran. Without `--json`, and for a command that has no `--json`, exit 2 stays the one line `dw-sdlc <command>: <problem> — <remedy>`, which `--json` prints on stderr as well. No exit code changes. Each `--help` says what `--json` prints on exit 2.
- 412061f: `dw-sdlc lead start <tickets…> [--name <name>] [--dry-run] [--wait <seconds>] [--json]` names and starts a Lead from the tickets `/sdlc-delegate` takes, such as `lead start "#525" "#530:opus/high" fable xhigh`; an issue may also be written as its number alone, since a shell reads an unquoted `#` as a comment. The first ticket names the Lead: an issue `lead-<n>-<slug>` from its title, read with `gh`; a Brief file, whose name starts with `worker-`, its file name with `lead-` in the place of `worker-`; any other path is a spec, `lead-<slug>` from its first heading, else from its file name. The first message is `/sdlc-delegate <tickets>`. `--name` stays for a name in the dev's words, and `--prompt` is gone. The answer of a start gains `prompt` and `next`. `--dry-run` starts nothing and exits 0 unless an argument is bad: `details` holds `canStart`, a `reason` when false, `name`, `prompt` and the config a Recap carries, and `next` is the start when `canStart`, else the Worker's start line through `worker line`. An issue whose title `gh` cannot read gives no `name` and a `nameProblem`, and `canStart` is still answered. `canStart` is false where a real start refuses: outside herdr, in a Worker, in a linked worktree, or with no `worker.command`. A dry run with no ticket answers `canStart` and the config for work not yet filed. The name rule for a Lead lives in `worker-name.ts` beside the Worker's, and the issue-title read of `worker line` is shared.
- 8e8e430: `dw-sdlc pr context [--json]` reads what the title and body of a pull request need: the commit `convention` and `pattern`, the `footprint`, the pull request templates found with their text, the base, the Primitives block, the branch and its open pull request. It runs the `git fetch origin <base>` the Primitives block needs. Under `footprint` `local`, a `worktree-<...>` branch whose upstream is not `origin/<branch>` gets `details.branch.rename`, the slug of the Worker's name. `next` is the title, the body written to a file, then `dw-sdlc pr open --title <title> --body-file <file> [--draft] [--branch <new>] --json`; the plain output ends with the same steps. Exit 0 with the answer, 2 when it cannot run.
- d02ed9d: `dw-sdlc pr open --title <title> --body-file <file> [--draft] [--branch <new>] [--json]` makes the one write a pull request needs. It renames the branch when `--branch` is given, pushes with `-u` to the branch's own name, and creates the pull request or edits the open one; `--draft` applies to a creation only. `details` holds the branch, what was pushed and the pull request (number, url, `created` or `edited`, draft); `next` is the dev's `/sdlc-pr-ship <n>`, and the plain output ends with it. Exit 0 with the answer, 2 when it cannot run, with `performed` listing the rename, push and `gh pr create` that ran before the stop.
- 6ce575a: `dw-sdlc pr review` asks for a full review when the call names a `--reviewer`, as `--level` does, and `modeReason` names it. On a re-check `details.earlierReview` holds the body of the earlier review. `details.diff.command` and `details.diff.files` leave out the lockfiles the level count leaves out. `--post` waits up to 30 s, looking every 3 s, for GitHub to report a head the checkout just pushed, and exits 2 only past that. The `sweep` lens is `second-pass`.
- af3fe87: `dw-sdlc pr review [<n>] [-R owner/name] [--level light|standard|deep] [--reviewer <skill>] [--json]` reads what `/sdlc-pr-review` needs to review a pull request from a checkout of its head: the pull request and the issues it closes, the mode (`full`, `recheck` since the head an earlier posted review read, or `reviewed`), the Review level and why (`light` up to 100 changed lines, lockfiles left out; `standard` past them or on a workflow, hook, schema or migration; `deep` on `--level`), the Lenses it runs, the reviewer, the diff command with each file's changed head ranges, the written rules at the root and the Primitives the change touches. `--post <file> --reviewed <sha>` publishes the review in the file, `{ body, threads }`, as one `COMMENT` review on the head, the body marked with the head the review read; a thread off the head's changed lines stops it before anything posts. The new `review.skill` key names a reviewer the repository runs beside the built-in Lenses; the Ship script reads none of it. Exit 0 with the answer, 2 when it cannot run.
- 4b88526: `primitives --diff` in a repository with no Primitives catalogue exits 0 and prints nothing, with and without `--json`: no catalogue, no block. Exit 2 stays for an unreadable or invalid catalogue and for a `--root` that names no directory, and `primitives --paths` with no catalogue still exits 2 with "create it".
- 7d4b836: `dw-sdlc recap --json [--pr <n>]...` carries every fact a Recap rests on. The candidates for the next session move from `next` to `candidates`, so `next` holds Next steps here as in every answer: the dev's own, `/sdlc-sweep` when a Sweep would remove something and the command a close reason names, such as `git push`. `sweep` counts what a Sweep would remove by kind, a lock with its worktree, null in a linked worktree and `{ unread }` when it cannot be read; it removes nothing. `pullRequests` holds the state, `mergedAt` and checks of each `--pr`, beside the branch's own `pullRequest`. `details` holds `footprint`, `worker.command`, `worker.model`, `worker.effort` and `gate.command`, and under footprint `local` the `briefDir`; the defaults for a repository with no config (`claude`, `sonnet`, `high`, `github`) live in the CLI. The plain output ends in the steps.
- 5ad3b58: `dw-sdlc references add` lands one Reference in one call. It reads one entry on stdin, in a quoted heredoc, and makes the writes of `references setup`, each only when it would change; validates the entry with the parser of the References key; appends it as the last item of `references` in `.ai/references.json`, in the file's own layout; rewrites the Router's table; and syncs that `dir`. A refused entry, or a step of the setup that refuses, exits 2 with the field or the line in `error` and writes nothing. A failed Sync exits 1 with the entry and the table kept, the `reason` saying why, and no `git add` in `next`; there is no rollback. With `--json` the answer holds `dir`, `synced`, `details` (`entry`, `files`, `sync`, `changed` and `whens`, the `when` of every entry) and `next`: when no line of the root agent instructions points at the References' Router, the agent's step to propose a row for them from `details.whens`; then the dev's `git add` of the files the run changed, by name. The plain answer ends with the steps.
- 72bb037: `dw-sdlc references inspect <repository> [--json]` reads one repository and answers the draft of its Reference, for `references add`. It takes a URL `git` can fetch, `owner/repo`, or a folder link `https://github.com/<owner>/<repo>/tree/<ref>/<path>`, whose ref is the longest branch or tag that leads `<ref>/<path>` and whose part is what follows it. It looks for the setup's refusals first, then reads the repository through a shallow, blobless clone in a temporary directory, with `gh`'s credentials for a `https://github.com/` URL, and deletes it before it answers; it writes nothing in the repository. `details` holds the `ref` with its `why` (the link's ref or the default branch's head, or the tag of a release a Node dependency pins: an exact or `catalog:` pin gives the `{name}` tag template, a range the installed version's tag), the `part`, its `siblings`, the file `counts` per directory, the `dirs` candidates marked when taken, the `readmes`, the `licences` with the path each covers, the draft `entry` and the `entries` the file holds. `next` proposes the siblings for `only` and `skip` from the counts, picks `dir`, writes `what` and `when`, then runs `references add --json` with the entry in a quoted heredoc, each step dropped when it has nothing to act on. An entry that already covers the request, a folder link no branch or tag leads and a part the tree lacks are exit-0 stops with a `reason` and an empty `next`. Exit 2 for a bad argument, an unreachable repository and a refused setup step.
- ec3d9d6: The Review leaves `pr ship`. Under `pr.merge: auto` the script merges a head on green CI or a Gate mark, with no open review thread and no change request, on the viewer's own pull request; it waits for nothing else, and a stale `dw-sdlc/review` status on the head changes nothing. `pr reviewed`, `pr ship --review`, the `pr.review`, `pr.reviewFull` and `pr.reviewCommand` keys, the review limit, the read mark and the `review`, `mark-reviewed` and `review-limit` Actions are removed; a layer that still sets a `pr.review*` key turns invalid, so strip it before updating. Under footprint `local` the git dir keeps only Gate marks, `.git/dw-sdlc/gates/<n>.json`; `.git/dw-sdlc/reviews/` is no longer read.
- 522c898: `dw-sdlc session name <topic> --role lead|worker [--json]` builds the session's name from a topic: lowercase, the `lead-` or `worker-` prefix added when the topic lacks it, cut to 32 characters; a topic with a character outside `a-z`, `0-9`, `-` and `_` is exit 2. It reads the name herdr holds with `hc get`, and renames only when that differs. The answer carries `details.name`, `details.previous` (`null` for none) and `details.renamed` (`false` when herdr already held the name), and a `next` step for the agent, which the plain line ends with. `session ls` and the refusal outside herdr stay.
- ab1a508: `dw-sdlc setup --json` answers its facts under `details` beside `next`: `{ details: { dryRun, files }, next }`, the shape every other command that answers `next` uses. `--help` states it.
- 588818d: `dw-sdlc setup --json` answers `{ dryRun, files, next }`: each file is `{ file, outcome, detail? }`, and `next` is the agent's steps in order. After a refused `package.json` for a new dependency, `next` is the one question: ask the dev whether to pin `dw-sdlc <version>` as a devDependency, a yes also adding the gate key, and on yes run the dry run again with `--add-package`. Any other `refused`, a new dependency's beside it included, gives an empty `next` and the run stops. A clean dry run gives the real run with the same flags and `--json`. A real run that wrote gives `<manager> install` when it wrote `package.json`, then `dw-sdlc config`, then `dw-sdlc doctor --json`, then `<manager> exec dw-sdlc gate` when it wrote the `gate` key; a run that wrote nothing gives an empty `next`. The plain answer ends with the steps as a line `next — agent: …`, and with no line when `next` is empty. `--root` and `--home` carry to `config` and `doctor`. `--help` states the answer and the exit codes, and under `--json` exit 2 prints `{ error, remedy, performed }`.
- 4366740: Every answer of `pr ship --json` carries `next`, the ordered steps the agent follows without guessing the next command, and each blocker carries its own `next`, so one push answers every blocker. A step is `{ by, run }`, an exact command, or `{ by, do }`, one line of judgement carried out on `details`; `by` says whether the agent or the dev takes it, and the agent prints the dev's and never runs them. `command` is gone from the answer: the dev's command is a `by: "dev"` step, and a park with nothing for the dev to run has an empty `next`. Each thread under `details.threads` at `address-review` carries a `resolve` and a `reply` command, `<text>` the reply's only blank. At `wait`, `next` is the same call with `--wait --json`. The plain line is the label and the reason, the recheck, then each step in order, marked agent or dev. Exit 2 keeps `{ error, remedy, performed }` and has no `next`.
- 2d0d997: `pr ship` checks the local checkout before it hands the agent a fix (`fix-conflicts`, `fix-ci`, `address-review`, `prove-locally`). On the pull request's branch, by its own name or its upstream's, behind the `head` GitHub holds, `git pull --rebase` comes first in `next`. On another branch, on a detached HEAD, or on the pull request's branch with a commit the pull request lacks, the answer is the new Action `park wrong-checkout`, exit 30: the one step is the dev's `git switch <branch>`, and the reason names where the checkout is and where it should be. A call that names the pull request with `-R` checks no checkout, so it ships from any directory.
- 52a9b8f: `pr ship` parks the new Action `ci-limit` on the third head in a row whose CI failed, the head counted: exit 30, the failing checks under `details.checks`, and in `next` the dev's two ways on, fix it themselves or say "merge without CI". The count reads the pull request's last 100 commits, each now read with its CI state. A head the update-branch merge made counts, CI unavailable with no Gate mark on the head counts, and a green head or a Gate mark resets the count; a commit no check reported on counts for nothing. A rebase or a force push rewrites the history and restarts the count. A rerun is no head: red again on the same head is plain `fix-ci`.
- cbcc611: `pr ship` finishes the Landed branch at `done`. In the main checkout `next` is one agent step, `git switch <base> && git pull --rebase && git branch -D <branch>`, holding only what the state allows: no `git switch` when the checkout is on another branch, no `-D` when the branch is not local or its tip is not the merged head, and then a `do` step says the branch stays and why. While the head ref still stands on the remote, `git push origin --delete <branch>` follows as the dev's step; a fork's branch is named nowhere. In a linked worktree the one step is the dev's `/sdlc-sweep`. A call that names the pull request with `-R` reads no checkout and answers as before. The script never passes `--delete-branch`.
- f3606b9: `pr ship --wait` waits inside the script. It polls every `recheckAfter` and prints nothing until it returns one document, the first answer that is not `wait`, so a wait costs one model turn. Its limit is the 40 min CI budget: a `ci-pending` wait past the budget answers `park ci-stuck`, and at its limit `--wait` answers `wait` again with the same step, the same call with `--wait --json`. When `DW_SDLC_NOW` is set, `--wait` does not sleep: each poll moves its own clock on by `recheckAfter`.
- 956330e: `pr ship --without-ci` carries the dev's word "merge without CI" for one call. A Gate mark on the head stands in for CI, whatever CI says; without one the answer is `act prove-locally` with `dw-sdlc gate --mark` as its step, CI unavailable included, with `gate.steps` or without. It moves aside the CI rows only, `fix-ci`, `unverified`, `ci-pending`, `ci-stuck` and `ci-limit`: conflicts, threads, changes requested, a required approval, a draft and another author's pull request block under it too. It does not imply `--merge`. Every merge it runs or names for the dev is `gh pr merge <n> --admin --squash --match-head-commit <head>`, and a merge GitHub refuses parks `ready-to-merge` with that command as the dev's step. Without `--without-ci` no merge carries `--admin`.
- 2d70128: `worker start` and `lead start` refuse by one rule: exit 2 with a remedy outside herdr, in a Worker (a caller whose terminal carries the label `role=worker`) and in a linked worktree. `worker start` used to resolve a linked worktree to its main checkout and start anyway; it refuses there now. `lead start` adds the refusal in a Worker. `session name` keeps its one refusal, outside herdr, so a Worker and a session in a linked worktree can still name themselves.
- 023e167: `dw-sdlc sweep --json` answers `next` beside `removed` and `kept`: one `{ by: "dev", run: <command> }` per kept item that has a `command`, in item order, and none for an item without one. The plain output ends with the steps, as a line `next — dev: <command> …`, and with no line when `next` is empty. Exit 2 in a linked worktree carries the remedy "run /sdlc-sweep from the main checkout". `--help` states `next` and the exit codes.
- f80a195: The Sweep stops a Worker only once it has reported its end. `worker report` reads the first word of the Recap it delivers and, when it is `done`, `act`, `wait` or `park`, sets the label `dw-sdlc.verdict=<word>` on the Worker's own terminal; a first word that is no verdict sets none, and a refused label exits 1 with the Recap delivered. The Sweep reads that label with `hc get` and stops a Worker with a verdict of `done` or `park`. A Worker whose turn ended with no report, such as on a round of a grilling or at a wait, is kept like one at work, with its terminal and worktree, and the Sweep names it as "its end not reported".
- 6b20127: `dw-sdlc worker line --brief <file> [--ticket #<n>] [--name <name>] [--model <model>] [--effort <effort>] [--json]` builds the line that starts a Worker on a Brief in a new terminal: `cd <main checkout> && <worker.command> --worktree <name> --model <model> --effort <effort> '<the Brief>'`, with the flags always there. The main checkout is the one a linked worktree belongs to; the model and the effort come from `--model` and `--effort`, else the Brief's `Model and effort:` line, else the config's `worker.model` and `worker.effort`. The name is `worker-<n>-<slug>`, the slug the first words of the ticket's title read with `gh`, else `worker-<slug>` from the Brief's file name; `--name` wins. The answer carries the line as `details.line` and as the dev's step in `next`, which the plain output ends with. The name rule and the Brief's model line move into modules `worker start` shares.
- 8d21de5: `dw-sdlc worker plan` hands the Lead a step for each Worker that needs one, at `wait`, `park` and `done`, never at `act`, in the order `hc ls` lists the Workers, each `do` step opening with `<name> (<address>):`. A blocked Worker gets `hc read <address> --lines 40`, then "tell the dev what it asks; never answer the dialog". One in `error`, or finished before a verdict of `done` or `park`, a `wait` line included, gets the same read, then "tell the dev". A live Worker whose turn ended (`done` or `idle`) with a `dw-sdlc.verdict` other than `wait` gets "read the Recap it sent", on every call while its terminal lives. A verdict of `wait` gets no step, as the Worker runs its wait and wakes itself. A turn that ended with no report gets "read its screen; a grilling round waits on the dev in its terminal, relay none". At `done` these come before the combined Recap and the Sweep. `--help` states each step.
- f8eb403: `dw-sdlc worker plan [<ticket>...] [<model>/<effort>] [--max-workers <n>] [--json]` reads a Lead's Delegation from GitHub and herdr on every call, so a Lead keeps no queue in its context. A ticket is an issue, read with `gh issue view <n> --json number,title,state,labels,subIssues,blockedBy` (an issue with open sub-issues turns into its sub-issues), or a spec or Brief file, which needs no read. The dev's word, `#13:opus/medium`, `#13:opus`, `#13:/medium` or a word with no ticket, sets a ticket's model and effort only where it says them, else both are `null`. The first call puts the tickets on the Lead's terminal as the label `dw-sdlc.tickets`, a bare call reads them back and `worker plan #30` adds one; `--max-workers <n>` stores `dw-sdlc.max-workers`, which a bare call reads and each start step carries. Each ticket is `started`, `ready`, `queued behind #<n>` or `skipped` with a `reason` (closed, `ready-for-human`, `needs-info`, blocked by an open issue outside the set); `blockedBy` within the set orders them. Workers are named `worker-<n>-<slug>`, or `worker-<slug>` for a file, by the rule of `worker line`, and matched to their ticket by the label `dw-sdlc.ticket`. `next` holds one start while no Worker of the Lead has started, then every ready start within the limit; `status` is `act` only when `next` holds a start, `wait`, `park` or `done`, with the exit codes of `pr ship` (0 done, 10 act, 20 wait, 30 park, 2 cannot run). `details` holds `worker.model`, `worker.effort`, `gate.command`, `maxWorkers` and `inFlight`. It refuses outside herdr, in a Worker and in a linked worktree.
- 23ebbd0: `dw-sdlc worker resume` clears the verdict of a Worker that a message resumes. When its terminal carries `role=worker` and its `dw-sdlc.verdict` label reads `done` or `park`, the command removes the label and says so in one line. The Worker is then in flight again: the Sweep keeps it with its worktree, and `worker start` counts it, until its next `worker report` sets the label again. A Worker with no verdict, one of `act` or `wait`, and every terminal without `role=worker` are left alone. A refused `hc label` exits 1 and says the label stays. The `sdlc` plugin's `UserPromptSubmit` hook runs the command on every message in a herdr terminal. `worker start` and the Sweep read the ended verdicts from one shared export, `hasEnded`, and their `--help` says when the label clears, as `worker report`'s does.
- 46abbf2: `worker start` marks the ticket, agrees with its Brief and counts the Workers in flight itself. `--ticket <source>` sets the label `dw-sdlc.ticket=<source>` on the Worker's terminal as it starts, `#12` or the path of a spec or Brief file. The model and effort come from the Brief's last `Model and effort:` line, `worker.model` and `worker.effort` when it has none, and `--model` and `--effort` override each its own value; a line naming no model or no effort is exit 2. The limit of three counts the Workers whose terminal is live and whose `dw-sdlc.verdict` label reads neither `done` nor `park`, so the Lead passes `--max-workers` only on the dev's word to raise the three. Exit 1 carries `next`, `hc read <address> --lines 60` and then "tell the dev; never send the Brief again or start the Worker twice", at the end of the plain line and under `--json`.

### Patch Changes

- 33d3b53: The `agents-map` description in the config schema says the Check judges only the skills the repository owns and skips what git ignores, such as the links pnpm adds from dependencies.
- 7f5c9e1: The `agents-map` Check judges only the skills the repository owns. It skips the entries of `.agents/skills` and `.claude/skills` that git ignores, and the `.gitignore` in `.claude/skills`, so the `pnpm-<package>-<skill>` links pnpm adds from an approved dependency do not fail the Gate.
- 91221b2: The Next step type and the plain ending of an answer, each step of `next` in order marked agent or dev, live in `src/next-step.ts`, which any command imports. `pr ship` answers as before, in JSON and in plain text.
- 5a9a644: `dw-sdlc pr ship` counts an unresolved review thread whether or not GitHub marks it outdated. A push that moves a thread's line no longer lets the pull request merge past it: a thread whose last comment is someone else's gives `act address-review`, one the viewer wrote last parks `awaiting-reply`.
- 035877d: `sdlc-recap` names the form of a Recap's verdict line: the Action word, a colon, then the sentence, as `done: #628 is merged.` `worker report` reads that form and sets the `dw-sdlc.verdict` label. Its source is unchanged apart from a comment.
- 4e8a4a1: `pr ship --without-ci` names the merge at `partial-read` without `--admin`: the read missed a failure or an open thread, so GitHub keeps enforcing its protection and the dev adds `--admin` by hand once they have looked. Every other merge under `--without-ci` keeps `--admin`.
- 4461283: The `worker` key's schema description no longer points at `pr.reviewCommand`, a key the Ship script's Review took with it.
- 88ea0a7: `dw-sdlc pr ship --wait` no longer exits 2 when its sleep overruns its limit, as a suspended machine's does. The overrun counts as the wait passed: the loop reads the pull request again, and the 40 min limit still holds, read from the clock.
- c9fe06c: `pr ship` no longer merges a pull request it has just marked ready on a check the draft's run left skipped. Within 120 s of the ready, each workflow with a skipped check on the head waits as `unverified`, whatever else passed, until a check of its own workflow starts after the ready; that run's result then decides. A skip never ends the wait, however late GitHub records it. Another app's skipped check waits for a check of its own name. A head committed after the ready never ran as a draft and does not wait. With no run of a skipped workflow by the end of the grace, its skip reads as any skip.
- 3b92f52: Stopping a timed-out tool, or the Gate's running command, no longer fails with `kill EPERM` on macOS when every process of its group has exited but waits to be reaped. That group counts as gone. An `EPERM` from a group with a live process, one of another user, still fails.

## 0.28.0

### Minor Changes

- 3d9094b: `pr ship` waits on CI about as long as CI takes in the repository: a `ci-pending` wait's `recheckAfter` is the median time CI took on the heads of the 10 newest merged pull requests, less the time since the first start on this head, between 60 and 600 s, and 60 s when no merged head shows a run. At the review limit, a fix since the last read mark that changes a test file gets one `light` Review, `details.source` `limit`, once the Gate is green on the head, by CI or a Gate mark; the script waits while CI runs and parks only when that Review leaves a Finding open or the Gate can no longer turn green.

## 0.27.0

### Minor Changes

- 3473a52: With no committed `.ai/agentic.config.json`, the local layer sets `pr.merge`, `pr.review` and `pr.ciUnavailable` freely. It is then the repository's only word on how a pull request ends, as in a repository the dev does not own under footprint local. A local `pr.review: light` there no longer drops the file and runs the strictest set. Beside a committed file the local layer still only tightens these keys, and its guardrails only tighten either way.

## 0.26.0

### Minor Changes

- bd78547: Add `pr.ciUnavailable`, default `ci`, and `dw-sdlc gate --mark`. CI unavailable is a GitHub Actions job that failed with no step run, as GitHub leaves it under a billing lock. Under the default `ci` it fails as any check does, so nothing changes. Under `gate`, a head with such a job answers `act prove-locally` with `gate.steps`, or parks `ci-unavailable` with the merge command without them. A Gate mark on the head then stands in for the job. `gate --mark` leaves that mark when the Gate passes on a clean tree whose HEAD is the pushed head of its pull request: the commit status `dw-sdlc/gate`, or under footprint local a record in `.git/dw-sdlc/gates/<n>.json`.

## 0.25.0

### Minor Changes

- 0b16f4a: Add `dw-sdlc session name <name> --role lead|worker`, which names the calling herdr session: it sets the labels `role` and `name` on `$HC_TERMINAL_ID` with `hc label` and renames the tab that holds it. Add `dw-sdlc session ls`, which lists every live session with its role, name, status and folder, where `worker ls` lists only the Workers of one Lead.

## 0.24.0

### Minor Changes

- a5c05b9: `guardrails.envFiles.deny` reaches any path, not only env-named files. The default `deny` gains `**/config/master.key` and `**/config/credentials/*.key`, a Rails app's keys. A `deny` list in a layer replaces the default one, and a local layer that leaves a default entry out loosens, so it is dropped. The setup writes a deny rule for each such file git knows.
- f5d7d12: Add the `footprint` key, `github` by default or `local`, which any layer may set; a layer that names `local` keeps it even when invalid. Under `local` the Ship script, `pr reviewed` and `recap` post and read no `dw-sdlc/review` status: the Review state of pull request `<n>` is `.git/dw-sdlc/reviews/<n>.json` under the common git dir, a map of head to `clean`, `findings`, `off` or `accepted`, and every decision is the one the statuses would give. `pr reviewed --off` records a head no one read, the command `pr ship --dry-run` names for it under `local`. The doctor's `config` line names the footprint.
- f49239c: Widen the `ticket-key` commit preset to a ticket key (letters and digits, `AB2-12`) ahead of the Conventional Commits form: `build` and `style` join the types, and a scope and `!` are allowed. The doctor reports `commit rules off` where no layer sets a convention, pattern or trailer.

## 0.23.0

### Minor Changes

- ef5ccd2: Add the `pr.reviewFull` key: a list of Primitive ids from the catalogue. Under `pr.review: auto`, a change to the code of a listed Primitive routes a `full` Review whatever its size. The dev's `--review` and a fixed `pr.review` still stand. The key fails closed to `full` when the catalogue is missing or lacks a listed id, the local layer adds ids and never removes one, and the `primitives` Check reports an id the catalogue lacks. No ids ship by default.

## 0.22.0

### Minor Changes

- 25afa12: Add the `pinned-actions` Check: every `uses:` in a workflow names a full commit SHA with a `# vX.Y.Z` comment, a reusable workflow of the organisation's own included. It is off by default.

## 0.21.2

### Patch Changes

- 4c281e2: `pr ship --help` names the second case of exit 2: GitHub refuses the compare it reads after a read mark, which decides whether the mark's Findings still stand.

## 0.21.1

### Patch Changes

- 8c30379: - A local layer that sets `guardrails.filteredOutput` to `allow` over a committed or default `deny` loosens it, so the layer is invalid as for every other guardrail; the resolved config shows `filteredOutput`, `deny` by default and in the strictest set.
  - While a config layer is invalid and no valid layer sets a commit convention, pattern or trailer, `dw-sdlc config`, the session-start report and the doctor say the commit rules are off until the layer is fixed, beside the strictest defaults the guards run on.
  - `dw-sdlc gate` runs each Step and run script in a process group of its own and passes SIGINT, SIGTERM and SIGHUP to that whole group, so no process a Step started outlives the Gate; a second signal kills the group as it ends the Gate.
  - Every command that takes `--root` (`gate`, `check`, `primitives`, `config`, `doctor`, `setup` and `references setup`) stops with exit 2 when it names no directory, instead of judging the empty repository a typo leaves: `gate` read green there and `setup` wrote into it.
- 8c30379: `setup`, `config`, `doctor`, `references sync` and `references setup` print what stops them as `dw-sdlc <command>: <problem>`, as every other command does, in place of their `guardrails:setup:`, `agentic:check:`, `guardrails:doctor:`, `references:sync:` and `references:setup:` prefixes, and every exit code stays as it was; `setup` in a checkout whose git dir lies outside it, as a submodule's, writes the local layer and settings into the checkout instead of beside the git dir.
- 8c30379: `pr ship` counts a check not yet started from the head's ready when it left draft after its commit, so CI queued right after the script marks a draft ready waits as `ci-pending` instead of parking as `ci-stuck`.

  `pr ship` never posts `off: lockfiles only` over an open Finding: under `pr.review: auto` a push that changes only lockfiles after a read mark gets a `light` Review, and three Reviews with Findings open park as `review-limit` at every depth, `pr.review: off` included; only the dev's `--review off` posts past the limit.

  `pr ship` reads the head's `dw-sdlc/review` status by its name when the pull request has more checks than the first 50 it reads, so a reviewed head whose status the rollup lists past them no longer asks for a Review again.

  `pr ship` with no number finds the checkout's pull request through the one lookup `recap` uses, so a `gh pr view` failure other than no pull request reads `gh pr view failed: …` with the network remedy, not as a pull request to name.

  `pr ship` counts the read marks on heads an amend left behind after the last success toward the three-Review limit, so a fix amended and force-pushed after each Review with a Finding open parks as `review-limit` at the third, as after a rebase, instead of asking for a Review again.

  `pr ship` names the ready beside the commit when it parks a head no check reported on as `unverified`, since the grace counts from the later of the two.

  `pr ship --help` names the three-Review limit: `review-limit` parks at every depth, `pr.review: off` included, and only the dev's `--review off` posts past it.

  `pr ship` names a read mark in `details.open` when commits of the branch's own came after it with no change since, as an empty commit that runs CI again, so a fresh session reads the whole pull request instead of an empty diff and never posts a success over the mark's Findings. A push after a read mark now reads one compare, the changes since the mark.

  `pr reviewed` reads the pull request without the compares a Review's standing needs, so a compare GitHub refuses, as a 502 on a large diff, no longer stops it posting the status.

  `pr ship` reads from a read mark a force push left behind after the last clean Review, so a mark on a dropped head is never carried past by the clean read before it: the head gets a Review from the mark, or of the whole pull request when the own changes are as the mark read them.

- 8c30379: `sweep` reads each worktree again just before it removes it and keeps one whose HEAD, branch or lock changed since it was judged, or that holds a file or a paused operation by then, so a commit a Worker makes while it is stopped stays; a branch goes only while it points at the commit judged Landed.
  `sweep` keeps a worktree whose removal outlives its time limit, now ten minutes, with the limit it hit, and goes on, so what it removed before and after is still reported; it no longer stops with exit 2 there.
  `sweep` keeps a branch a rebase paused in a kept worktree works on, with that reason and no command, where it planned to delete a Landed one and named `git branch -D` for another, both of which git refuses.
  `sweep` lifts a stale Claude Code lock whose session name holds a letter `git worktree list` quotes, as a non-ASCII one or a quote, which it kept as a lock of another kind; it reads the list with `-z`.

## 0.21.0

### Minor Changes

- e1963f5: The `markdown-refs` Check judges a URL into the GitHub repository `origin` names, at its default branch: a `github.com/<owner>/<name>/blob|tree/<branch>/` or `raw.githubusercontent.com/<owner>/<name>/<branch>/` URL fails when its path, or its heading anchor, does not resolve in the tree. It reads such a URL inside a code fence too, where a config example's `$schema` lives. The default branch is the one `origin/HEAD` names, else `main`.

### Patch Changes

- 09c1f1c: `pr ship --help` names `details.open`, the read mark no later commit answers, over which the Review reads the whole pull request, and `details.paths`, the files a Review after a merge or a rebase reads.
- c019a30: `pr ship` keeps a read mark binding across a merge or a rebase. A read mark on the head, or one a merge of the base or a rebase came after with no fix showing in the own changes, is named in `details.open` on the `review` answer. The Review then reads the whole pull request, with no `details.since` or `details.paths`, and no success carries over the mark. The three-Review count also reads the commits under each head a force push left behind, along its first parents, so a read mark with a fix pushed after it, then a rebase, still counts.
- 2cb342d: `pr ship` keeps a Review's read across a rebase. When the history holds no head a Review read, it takes the newest head a force push left behind that a Review read, from the pull request's timeline. A clean read whose own changes match the head's carries its success. Any other read becomes `details.since`, with `details.paths` naming the files whose own change moved. The read marks on left-behind heads count toward the three-Review limit.

## 0.20.0

### Minor Changes

- 47c6bc7: Inference no longer names a commit convention. A repository whose config sets neither `commit.convention` nor `commit.pattern` resolves with no pattern, so its commit subjects go unchecked, and `dw-sdlc doctor` reports `commit unchecked`.

### Patch Changes

- b5e1dd9: The doctor names `/sdlc-kickoff` among the skills a missing `sdlc-sessions` leaves out.
- 8acac51: `pr ship --review <depth>` buys one Review past the limit of three, and only one: a fourth Review that leaves a Finding open parks the pull request as `review-limit` under the flag too, which the skill repeats on every later call.
- c31e29c: `pr ship` keeps the Review of a fix to the pull request's own changes when the base was merged in after the head a Review read: `details.paths` names the files whose own change moved, and `pr.review: auto` routes the depth on those files alone, so a merge of the base no longer routes a small fix to `full`.

## 0.19.0

### Minor Changes

- 728d74d: `dw-sdlc sweep` names `git switch <base> && git pull --rebase` for a Landed branch the main checkout has checked out, when its tree is clean and nothing is paused there, so the next Sweep can remove the branch. A linked worktree's branch keeps no command.

### Patch Changes

- 9f4ba1a: The doctor's `jq` FAIL links the install page for every platform, https://jqlang.org/download/, in place of `brew install jq`.
- 9f4ba1a: The config schema's `$id` names its path on `main`, `packages/dw-sdlc/config/agentic.config.schema.json`, so a `$schema` the setup writes without a marketplace clone resolves again.
- a9cdd8c: The config schema's description names `pr.review` beside `guardrails` and `pr.merge` among the keys the local layer may tighten and never loosen, as the resolver enforces.

## 0.18.0

### Minor Changes

- 6d20bbe: `dw-sdlc primitives --diff <base>` names the Primitives a change removes, adds or extends, as a markdown block for a pull request body or as `--json` with each Primitive's summary and docs. `dw-sdlc recap --json` carries the Primitives of the session's branch. The `primitives` Check fails an id that does not start with its group and a `.` or a `-`, and a `docs` entry that names a superseded or deprecated decision record.
- a193f43: The Gate ships `skill-sections`, a Check that holds each README section a skill copies between `<!-- README.md#<anchor> -->` and `<!-- /README.md#<anchor> -->` to its source. It fails a part that differs from its section, a part whose anchor names no heading, a part no Primitive lists among its docs, and a marker without its pair. `dw-sdlc check skill-sections --write` writes each part from its section.

### Patch Changes

- 99ec8ef: `dw-sdlc gate` keeps a SIGINT or SIGTERM that reaches it just as its last command ends. The run stops and is not stamped green by `--cache`.

## 0.17.0

### Minor Changes

- dae963e: The `disable-directives` Check fails every Disable directive in a comment that gives no reason: `oxlint-disable*` and `eslint-disable*` in every form, `@ts-expect-error` and `@ts-ignore`, `rubocop:disable` and `noqa`. A reason is text after `--` on the directive's line, text after an `@ts-` directive, or a comment on the line above. A directive inside a string is none. Its options are `true` or `{ files, exempt }`, and `exempt` defaults to `references/**`, `**/vendor/**` and `**/node_modules/**`. A failure in `--json` carries `directive` beside `file` and `line`.
- 93d899f: A Step of `gate.steps` is a command string or `{ "command": "…", "hint": "…" }`, and a `gate.checks.run` entry takes a `hint` beside `name` and `command`. When the Step or script fails, the Gate prints `hint: <text>` under its failure line. The Gate's `--json` carries `hint` on every Step and Check report, `null` where there is none.
- dae963e: The config schema takes `guardrails.filteredOutput`, `"deny"` (the default) or `"allow"`. `deny` refuses a check command whose output a pipe feeds to `head`, `tail`, `grep`, `sed`, `awk`, `less` or `more`; `allow` turns that guard off.

## 0.16.1

### Patch Changes

- cd91f3d: `dw-sdlc pr ship`: a reviewed draft of the viewer is marked ready even when no check has reported on its head. A draft starts no run, so the head waited on a check that never came and parked as unverified; a pull request that is not a draft keeps the rule.
- 19d1978: `dw-sdlc pr ship` updates a branch from its base only when GitHub reports it `BEHIND`, under a rule that a branch be up to date. A branch only behind its base merges as it is, one CI run fewer, and the read makes no compare to judge it behind.
- 573653e: `pr ship` answers `done` with no `git push origin --delete <branch>` for a merged pull request from a fork: its head branch lives on the fork, not on `origin`.
- 356dc4d: `dw-sdlc worker start`: when the fetch of origin's default branch fails, the remedy names `git remote set-head origin --auto`, which repairs an `origin/HEAD` that names a branch gone from the remote.

## 0.16.0

### Minor Changes

- aeb814c: `dw-sdlc lead start --name <name> --prompt <first message>` starts the next session as a Lead in a herdr terminal of its own: `role=lead`, the caller's space, `--outlive-parent` and the main checkout, on `worker.command` without `--dangerously-skip-permissions` and without `--worktree`. It names the tab, reads the first message back without sending it twice, and refuses outside herdr and in a linked worktree.
- aeb814c: `dw-sdlc recap` lists the candidates for the next session under `next`: the open issues labelled `ready-for-agent` with no assignee and no open blocker, the open sub-issues of an issue the branch's pull request closes first, then the rest in issue order.

## 0.15.2

### Patch Changes

- af184cc: A tool the package stops at its time limit takes every child it started with it: each tool runs in a session of its own, and the limit stops that whole process group. The tool has no controlling terminal, so a prompt on `/dev/tty`, as ssh's for a host key or a passphrase, fails at once. Ctrl-C on the terminal stops the package, not the tool, which runs on to its own end.
- 68e8ca2: `dw-sdlc pr ship` names `git push origin --delete <branch>` in `done` only while the head branch still stands on the remote; once GitHub has deleted it, `done` carries no command.
- fc29902: `dw-sdlc setup` writes no local config layer that would hold only `$schema`, and prints `skipped` for it. A pin flag, a package manager the committed config leaves unset and the lockfile names, or `cswap` on PATH still gets the layer written.
- 358ce87: `dw-sdlc worker start` fetches origin's default branch before it starts the Worker, so the Worker's worktree begins from origin's tip, not from the ref the clone last fetched. A failed fetch starts no Worker and exits 2.

## 0.15.1

### Patch Changes

- c1bb505: `dw-sdlc pr ship` waits for the run a draft's `ready` starts: a ready head whose every check was skipped is unverified, and parks for the dev when no run comes within the grace.

## 0.15.0

### Minor Changes

- e503767: `dw-sdlc pr ship` parks a pull request whose changes-requested review a push has answered as the reviewer's turn: `park awaiting-review`, actor `dev`, no command, the reason naming each reviewer. A review is answered when a non-merge commit follows the commit it read, which the one GraphQL query reads from `latestReviews` and finds in the commit history; dates are never compared, since the script's own `update-branch` merges the base after a review. A review whose commit has left the history, after a force-push or past the last 100 commits, counts as unanswered, and so does the pull request while any one of several reviewers asking for changes is. The new row sits right after `awaiting-reply`, so the pull request's own Review and CI run first, and `awaiting-review` rides in `blockers` of any earlier Action. A review still unanswered answers `act address-review`.

### Patch Changes

- 379c730: `dw-sdlc` exits 2 with one line on stderr when a command throws what it has no answer for, such as a config path that is a directory or a `TMPDIR` it cannot write to. Exit 1 stays what a command answers once it reaches a verdict.
- c0e19e0: `dw-sdlc doctor` warns on its `hc` line when `hc` is absent and `sdlc-sessions` is enabled, since `/sdlc-delegate` then has nothing to start Workers with; without that plugin the line stays INFO. The `sessions` line of a machine without the plugin names all three of its skills and the command that installs it.
- 379c730: Every short-lived child process `dw-sdlc` runs has a time limit, 2 minutes, and 10 for a clone, a fetch or a scan of a repository's history. A tool that hangs stops the command with exit 2 and names the tool, where it used to hang forever; `dw-sdlc doctor` reports it on its own line and carries on. git never waits on a credential prompt, and every call has room for 64 MiB of output.
- efc15f4: `dw-sdlc pr ship` no longer merges a pull request with more checks or review threads than its one read holds. A failure past the first 50 checks, or an open thread past the first 100, showed in no row of the decision; the pull request now parks as `partial-read` with the merge command for the dev.

## 0.14.0

### Minor Changes

- 241f723: In herdr `dw-sdlc sweep` stops and removes the terminals of the sweeping session's own Workers. It reads them as `worker ls` does, the terminals whose parent is its own, finished ones included, and every other live terminal with the folder it works in. A Worker whose status is none of working, blocked or unknown is stopped (`hc kill`) and then removed (`hc rm`) when its worktree goes in the same run, before the stale lock, the worktree and its branch; the worktree is judged whole first, so a Worker beside a dirty worktree is never stopped. A live Claude Code lock on that worktree that names the Worker's own program, the pid `hc get` reports, does not keep it: after the stop the lock is read again and lifted only when it is stale then, else the worktree stays and the line says so. Any other live lock keeps the worktree. A Worker whose folder is gone, with no worktree around it, goes under the same status rule, and a finished Worker is removed without a stop. Another session's terminal in a worktree keeps that worktree, named with the terminal's address and place and `hc kill` as the dev's command; the sweeping session's own terminal is never stopped. Terminals are items of kind `terminal`, `--json` gains `terminalsRead`, and outside herdr the output says no terminal was read. An `hc` that fails in herdr ends the Sweep with exit 2 before any removal; a stop that fails keeps the Worker's worktree with `hc`'s words and the Sweep goes on.

## 0.13.0

### Minor Changes

- 8780b76: `dw-sdlc pr ship` counts the read marks on the pull request's last 100 commits after the last review success of any kind, and at 3 or more with no success on the head answers `park review-limit`, actor `dev`, in the place of `act review`, under `--dry-run` too and at `full` and `light` alike. Its command is `dw-sdlc pr reviewed <n> -R <owner/name> --head <head> --accept`. The dev's `--review <depth>` answers `act review` past the limit, for that call only. `dw-sdlc pr reviewed --accept` posts `dw-sdlc/review` in state success, described "accepted by the dev, findings open"; with `--findings` it exits 2. The state `--verbose` adds under `facts` carries the count as `marks`.
- ed29eb2: `dw-sdlc pr reviewed --findings` posts `dw-sdlc/review` in state failure, described "read, findings open", on the head a Review read when it left a Finding open: the read mark. `dw-sdlc pr ship` takes the last commit before the head with a review success not under off or a read mark as `details.since`, and routes `pr.review: auto` on the changes from it, so the Review after a fix reads the fix alone. Only a success carries over a head that only merged the base in. A read mark with only merges after it is passed over, so the Review reads from the read before it and finds its open Findings again. The state `--verbose` adds under `facts` names that commit `lastRead`.
- a8114ef: `dw-sdlc sweep` removes a worktree locked by a Claude Code session whose process is gone. Claude Code's lock reason is `claude session <name> (pid <N> start <time>)`; the lock is stale when no process N runs or N started at another time, as a reused pid does. The Sweep lifts it just before it removes the worktree, only when the rest of the set passes, and puts it back if git then refuses the removal. A lifted lock is an item of kind `lock` in `removed`, before its worktree; `--dry-run` lifts nothing and says it would. A live lock keeps the worktree, named by its pid. A lock with any other reason keeps it, with the reason and `git worktree unlock` as the dev's command.
- ebdc270: `dw-sdlc sweep` also removes every linked worktree of the repository, wherever it lies, whose whole set passes: no modified or untracked file (ignored files aside), no paused rebase, merge, cherry-pick, revert or bisect, no lock, and its HEAD Landed, on a branch or detached. It removes the worktree without force, then deletes the branch it had checked out in the same run. A worktree it keeps is named with its reason: the files that hold it with the forced removal as the dev's command, the paused operation, the lock's reason, a HEAD that is not Landed, or git's own words when git refuses. The main checkout is never removed. `--dry-run` and `--json` cover worktrees; the exit code is 0 when only the default, the base or a protected branch is kept, and 1 when anything else is.
- 126f93c: `dw-sdlc sweep [--dry-run] [--json]` deletes every Landed local branch, run from the main checkout. It fetches origin, reads the base as the guard does (`baseBranch` of the config, else the branch `origin/HEAD` names) and judges Landed by the guard's rule: the tip is on the base, or a base commit since the fork holds the tip's tree or the verbatim patch-id of its whole diff. It keeps the default branch, a protected branch and a branch any worktree has checked out, and names each kept branch with its reason; a branch whose work is on no commit of the base stays with the forced delete as the command for the dev to run. It never forces and never writes to a remote. One line an item, or one document with `--json` listing `removed` and `kept`; exit 0 when nothing is kept, 1 when something is, 2 when it cannot run, a linked worktree included.

### Patch Changes

- 89a539d: `dw-sdlc gate` starts no command after one that SIGINT or SIGTERM ended, and compares no tree after such a Step. Ctrl-C reaches the running command and the Gate together, and the Gate can see the command's exit before its own signal. The Gate reports that command as stopped by the signal and runs nothing after it, as for a signal it gets itself, and the signal that reaches it late does not end it before its report. A command that traps the signal and exits with a code of its own stops the run only once the Gate sees the signal.
- 00ee726: `dw-sdlc pr ship` without a number finds the pull request of a branch pushed under another name, as `dw-sdlc recap` does. Where gh finds none for the branch itself, it asks for the head branch the configured upstream names, and acts on that pull request only when its commits hold the local head; otherwise it exits 2 and names the pull request it passed over.

## 0.12.1

### Patch Changes

- 2a3e684: `dw-sdlc recap` finds the pull request of a branch pushed under another name, open or merged. Where gh finds none for the branch itself, recap asks for the head branch its configured upstream names, and takes that pull request when its commits hold the local head. A merged pull request then reads as merged and an open one reports its Action, while a branch started from another's, before its first push, takes none of that branch's.

## 0.12.0

### Minor Changes

- a7c5115: The `sdlc-sessions` plugin adds `/sdlc-delegate`, which makes a session a Lead: it hands an issue to a Worker or splits the current work into Briefs, starts each Worker with `dw-sdlc worker start`, ends its turn, wakes on each Worker's Recap, relays what needs the dev and gives one combined Recap. It refuses outside herdr and in a linked worktree.

  `dw-sdlc recap` lists the session's live Workers when it runs in herdr, and a live Worker makes the close verdict no, under the reason `workers`. `dw-sdlc doctor` reports on its `hc` line whether herdr's `hc` is on the agent's PATH.

  `dw-sdlc worker start` looks for the Worker's tab for up to 10 seconds, or `--wait` when shorter, since the window lists it a moment after `hc run`. `dw-sdlc worker ls` and `dw-sdlc recap` show the folder a live Worker works in, its worktree, rather than the folder it was launched in.

- 6c56f1f: `dw-sdlc worker start`, `worker ls` and `worker report` start, list and hear from a Lead's Workers in herdr, so a Lead no longer writes `hc` lines by hand. They refuse outside a herdr terminal.

  `worker start --brief <file> --name <name>` runs `hc run` in the background with the name, the label `role=worker`, `--outlive-parent` and the repository as the folder, then `worker.command` with `--worktree`, `--model`, `--effort` and the Brief as the first message. The model and effort default to the config's `worker.model` and `worker.effort`. It refuses a fourth live Worker of the same Lead unless `--max-workers` allows it, names the Worker's herdr tab, and exits 1 when the Worker shows no work within `--wait` seconds, its terminal has ended or herdr reports the first message unsent.

  `worker ls` lists the Lead's Workers with their state, status and folder. `worker report --to <lead> --recap <file>` delivers a Recap, as its path when it is long; while the Lead is blocked it waits and sends again, never with `--force`, and exits 1 when it gives up.

### Patch Changes

- bbadfe0: `dw-sdlc recap` counts a remote out of reach as holding nothing, so it exits with the close verdict instead of 2, and that remote can turn the verdict to no and never to yes.
- 55325cf: `dw-sdlc pr ship` updates a branch behind its base whether or not GitHub reports `BEHIND`. It judges "behind" from the compare of the base with the head, so in a repository with no rule that a branch be up to date, a pull request no longer merges without CI on the tree the merge makes.

## 0.11.0

### Minor Changes

- a7090bf: `dw-sdlc recap [--json]` reads the facts a Recap rests on and writes nothing. They are the branch, uncommitted changes, unpushed commits or a missing upstream, a paused rebase, merge, cherry-pick, revert or bisect, and whether the session sits in a linked worktree. It also reads the branch's pull request with the Action the Ship script's decision gives it, without performing that Action. It answers whether the session can be closed, with every reason: exit 0 yes, 1 no, 2 cannot run. The `sdlc-recap` skill of the new `sdlc-sessions` plugin rests on it.

  `dw-sdlc doctor` adds a `sessions` line for the `sdlc-sessions` plugin and the drift of its copy of the package. The state `dw-sdlc pr ship --verbose` shows under `facts` lists the pull request's `commits`.

## 0.10.0

### Minor Changes

- 77e12d0: `pr.review` takes `auto`, the new default, between `full` and `light`: strictest first full, auto, light, off. Under `auto` the Ship script routes the Review depth from the changes the Review would read, read through GitHub's compare from `details.since`, else the base, to the head. Lockfiles alone route `off`, posted as `off: lockfiles only`. A file under `.github/workflows/`, more than 100 changed lines outside lockfiles, or a change the script cannot size routes `full`: 300 files, more than the compare lists, or a file outside lockfiles the compare shows no patch for, such as a binary one. The rest routes `light`. The answer names `source: auto` and `details.reviewCommand` at every depth, so the agent may raise a routed `light` to `full`. An invalid layer still runs `full`. A carried status's `details` name only `since`: a carry reads at no depth.

  A depth the dev names with `--review` beats a carried status: `full` and `light` read the whole diff since the base, and `off` posts the status as `off: --review off`.

- ad33b95: `pr.review` and `pr ship --review` take `light`, between `full` and `off`: the `review` answer carries `depth: light`, and the plugin's `sdlc-pr-ship` meets it with one `sdlc-reviewer` subagent at medium effort over the diff, the files it touches and the Agent map. Strictest first: full, light, off; a local `light` tightens `off` and loosens `full`.
- df5040e: `dw-sdlc pr ship` names the last commit of the pull request that carries a `dw-sdlc/review` success under `details.since`, so the Review after a push reads only the changes from it to the head. A success posted under `off` does not count.

  A head that only merged the base in carries the status, as after `update-branch`. Every commit since the reviewed one must be a merge, and the pull request's own changes since the base must be the same at both. The script then posts `dw-sdlc/review` as `mark-reviewed`, described as `carried from <sha>`. Under `--dry-run` it parks with that command. The dev's `--review full` asks for a Review of the whole diff instead.

  A history that no longer holds a reviewed commit, after a rebase or a force push, names none, and the Review reads the whole diff since the base. Both reads go through `gh`, so they work under `-R` without a checkout.

- b3e78cd: The agentic config takes a `worker` key: `command`, the words that start a Worker's Claude Code session before its own flags (default `claude`), `model` (default `sonnet`) and `effort`, one of Claude Code's levels `low`, `medium`, `high`, `xhigh` and `max` (default `high`). Any layer sets any key; the key has no strictness order, and an invalid layer keeps what the valid layers name. `dw-sdlc config` shows the resolved key. `dw-sdlc setup` writes `worker.command` as `cswap run -- --dangerously-skip-permissions` into the local layer when `cswap` is on PATH, keeps a command already there, writes nothing without `cswap`, and shows the write on `--dry-run`.

### Patch Changes

- dd4d310: `dw-sdlc pr ship` exits 2 naming each Action that ran when the read after it fails, with `performed` on stdout under `--json`. An update counts when the head carries the base it read. A reason says "gh accepted" when gh exited 0 and the read does not show the Action yet, and a `mark-reviewed` whose head moved names both heads.
- 4bdd322: `dw-sdlc pr ship` records an Action under `performed` as `ok` when the read after it shows the Action took effect, whatever gh's exit status, and keeps gh's `exit` and `stderr` beside `ok`.

## 0.9.0

### Minor Changes

- 804c168: `pr.reviewCommand` in `.ai/agentic.config.json` names the slash command a `full` Review runs, `/code-review` by default. It is a non-empty string with no strictness order, so the local layer sets it freely, to `/pr-review-toolkit:review-pr code errors` for instance. While a layer is invalid it keeps what the valid layers name. `dw-sdlc pr ship` carries it as `details.reviewCommand` on a `full` `act review` answer.

## 0.8.0

### Minor Changes

- d3aca7e: `agents-map` fails when `CLAUDE.md` at the repository root is missing, a file of its own, or a symbolic link to anything but the map's path from the root, so Claude Code reads the map the Gate judges in every clone. Each failure names the remedy, `ln -s AGENTS.md CLAUDE.md` for the default map. A map that `file` names `CLAUDE.md` needs no link.
- 7bb48bb: `dw-sdlc pr ship` never asks the agent to review a pull request another author opened, such as a Dependabot bump or a version pull request, since the dev merges it. Every other row of the decision holds for it, conflicts and failing CI first. Once nothing holds it back, it parks as `ready-to-merge` with the merge command, with or without a `dw-sdlc/review` success on its head. The viewer's own pull request answers `act review` until its head carries one.

  The script marks only the viewer's own draft ready. Another author's draft parks for the dev as `awaiting-author`, with no command: marking it ready is the author's.

- 5a8deb6: `decision-records` takes a `fields` option that holds each record to more of its frontmatter. It names no field by default, and then the Check judges `status` alone. `date` is a `YYYY-MM-DD` day. Under `touches`, a record in force, its status `accepted` or `active`, names the paths it governs. Each is a file or directory git tracks or would track, or a glob that matches such a file. A `superseded` record names none. Under `superseded-by`, a `superseded` record names the number of each record that replaces it. Each number under `amended-by` is the number of a record in the same directory. A list is comma-separated after its key, or one `- ` item a line under it. Each failure names the record and the fix.
- 8bac62b: `dw-sdlc gate --cache` skips the run when the working tree, the resolved Gate and the version of dw-sdlc match the last green run in that checkout, so a pre-push hook that runs the Gate costs nothing on an unchanged tree. The tree is hashed with `git write-tree` over a copy of the index, untracked files in and ignored files out, and the real index is never touched. The stamp lives in the checkout's own git dir, so each worktree keeps its own, and holds the hash taken before the run, so a Gate that changes the tree runs again. A tree it cannot hash runs the whole Gate. A cached run prints `gate: green — cached, the tree matches the last green run`, or under `--json` a green document with `cached: true`. The cache is off without the flag and does not combine with `--update-baseline`.
- 8ba44d6: `dw-sdlc gate` watches every Step for Drift, on by default. Before and after each Step it records the content of every file git tracks or would track, and each file the Step created, changed or deleted fails the Gate, exit 1, as `packages/x/package.json: drift: "pnpm build" changed it — commit the change, or make the Step only read`; `created it` and `deleted it` name the other two. Drift does not stop the Steps after it or the Checks, `--json` carries each one in `failures` under the rule `drift`, and `--update-baseline` refreshes no baseline after it. Ignored files and edits made before the run never drift, so a stale generated file fails a local `pnpm check` as it fails a `git diff --exit-code` in CI. A tree the Gate cannot record, such as a directory outside git, makes it exit 2. The key `gate.drift` takes `"fail"`, the default, or `"allow"`, which turns the watch off for a repository whose Steps must write.
- 0b5df0c: Markdown is held by byte budgets alone, and `file-size-ratchet` holds code. `agents-map` holds the agent map to 10240 bytes and counts no lines. `markdown-budget` holds each glob to `maxBytes`, by default `docs/agents/*.md` at 6144 bytes; a list of budgets replaces the default, such as one that adds `GLOSSARY.md` at a budget of its own. `file-size-ratchet` defaults to its `tests` and `source` groups, so it judges no markdown file; a baseline entry for a markdown file is a stale entry, which `dw-sdlc gate --update-baseline` drops. The schema refuses `maxLines` under `agents-map` and under a `markdown-budget` budget, so a config that sets it makes the Gate exit 2, naming the key, until the key goes.
- 67e8d2f: `dw-sdlc gate` is quiet by default, in a terminal, for an agent and in CI. A green run prints one line per Step with its time, as `gate: step pnpm test — pass (71 s)`, one line per Check, as `gate: check primitives — pass`, and a last line, green or failed, and none of a Step's own output. A Step or `gate.checks.run` script runs with its two output streams captured into one, in the order written; when it does not pass, its last 50 lines print indented under its own line, as `gate: step pnpm test — failed, exit 1 (71 s); its last 50 lines:`, and its remedy reads `fix what it printed above; run it alone for the full output`. In a terminal a Step's line shows when it starts and takes its result in place when it ends; piped, each line prints once, finished. `--verbose` passes each command's output through live, colours kept, under a line naming it, and keeps no tail. `--json` keeps stdout to one document and, unless `--verbose` streams the commands to stderr, lets no command's output reach stderr; each Step and Check in it carries `tail`: the last 50 lines of a command that did not pass, null otherwise. SIGINT or SIGTERM sent while a command runs stops it and every command and Check after it, and the Gate still prints its report, the stopped command's last 50 lines and its failure line, `"<command>" was stopped by SIGINT`, included; a second signal, or one sent while the Checks the package ships run, ends the Gate at once. `dw-sdlc check <name>` captures a run script the same way and prints its last 50 lines when it fails. A command the shell cannot find or execute fails with its own remedy and exit 2.
- 71d26c6: `pr.review` sets the Review depth of a head no one has reviewed, `full` or `off`, and `pr ship --review full|off` overrides it for one call. The `review` answer names the depth and its source under `details`; under `off` the Ship script posts the `dw-sdlc/review` success itself, its description saying why. A local layer may tighten `pr.review` and never loosen it, and an invalid layer runs `full`.
- afd512a: A new Check, `routed-docs`, fails each document under `docs/` that no Task Router row of the agent map and no Primitive's `docs` reach, so a task leads an agent to every document that explains it. A row reaches a document through a code span in a cell after the first that names it, a directory above it or a glob that matches it; a Primitive reaches the documents its `docs` name, the heading anchor dropped. A path reads from the root, with or without `./` or `/` before it. `gate.checks.routed-docs` takes `true` or `{ files, exempt }` over the defaults `docs/**/*.md` and `docs/research/**`, and the schema refuses any other option. The map is the file `agents-map` reads and the catalogue the one `primitives` reads. A map with no Task Router table fails once on the map, a missing map exits 2, and a catalogue that is missing or invalid reaches nothing. Each unreached document fails with `no Task Router row or Primitive reaches it — add a Task Router row, name it in a Primitive's docs, or exempt it`. The Check runs after `agents-map` and stays off until a repository turns it on; the setup writes it as `false`.

### Patch Changes

- be85f88: `dw-sdlc references setup` writes the Router's block in the shape oxfmt leaves it in: a blank line after the start marker and before the end marker, each `when` trimmed, and each column padded to its widest cell, the delimiter row's dashes included. A cell's width counts two columns for an emoji or an East Asian wide character and one for any other grapheme, which matches oxfmt on Latin text, CJK, Hangul and emoji. A Gate that runs oxfmt passes on the Router the setup writes after such a `when` changes. A `when` in a script with combining signs, such as Devanagari, or holding a rarer wide character, still gets its table padded again by the formatter.

## 0.7.0

### Minor Changes

- 7198567: `dw-sdlc pr ship [<n>] [-R owner/name] [--merge] [--dry-run] [--json] [--verbose]`, the Ship script, reads one pull request through `gh`, decides the Action it needs next and performs its own: it updates a branch behind its base, marks a draft ready and squash merges a ready pull request with `--match-head-commit`. It answers the first Action that is not its own as one line, or one document with `--json`, and exits 0 done, 10 the agent's turn, 20 wait, 30 the dev's turn, 2 when it cannot run. `pr.merge` in `.ai/agentic.config.json` says who merges: the script under `auto`, the dev under `ask`, the default, and the script for one call under `--merge`; a local layer may tighten it and never loosen it. `dw-sdlc pr reviewed <n> --head <sha>` pins a clean review to the head it read as the commit status `dw-sdlc/review` in state `success`, and posts nothing once a push moved the head.

## 0.6.0

### Minor Changes

- 9512469: References live in `.ai/references.json`, an object with `$schema`, `version` and `references`, validated against `config/references.schema.json`. A `references` key in `.ai/agentic.config.json` is refused by `dw-sdlc references sync` and `dw-sdlc references setup`; the setup moves it into a missing `.ai/references.json` and drops it from the config, keeping the config's layout. A repository with neither gets the file with no References.

## 0.5.1

### Patch Changes

- b8ae934: `dw-sdlc doctor` names a snapshot install's path only when `claude plugin list --json` gives it as a string; any other value reads `installed at ?`, as an unknown version reads `?`.

## 0.5.0

### Minor Changes

- f30acad: `comment-budget` reads the JavaScript, TypeScript and shell (`.sh`) files under its `roots`, with one budget and one failure line for all three. A shell block is a run of `#` lines, each alone on its line. A `#` opens a comment only where it starts a word of code, so a quote, a `${…}`, an arithmetic `((…))`, a heredoc body and the shebang on line 1 hold none. A shell block over the budget fails the Gate, as a JavaScript one does.

## 0.4.0

### Minor Changes

- a3f8c96: `dw-sdlc check <name> [--json] [--root <dir>]` runs one Check of the Gate by its name: a script under `gate.checks.run` or a Check the package ships, without the Steps and the other Checks. A shipped Check runs on the setting `gate.checks` gives it, and on its defaults where the config sets it `false` or leaves it out. The lines, the exit codes and the `--json` document are the Gate's; a name no Check carries exits 2.
- e5ca2bc: `dw-sdlc setup` adopts the Gate in a repository with a `package.json`: `--add-package` pins `dw-sdlc` as a devDependency at the version that runs the setup, refused without the flag, and the committed config gains a `gate` key when it has none, with `agents-map`, `markdown-refs`, `temporal-language` and `comment-budget` on and every other Check `false`. A machine whose settings still enable `guardrails@dw-sdlc` or `references@dw-sdlc` gets a `by hand` line with the `enabledPlugins` edit.

## 0.3.0

### Minor Changes

- 7dd29fd: The doctor and the setup read the `sdlc` plugin, the one plugin of the dw-sdlc marketplace in place of `guardrails` and `references`, and the doctor's `package` line names a drift between the `dw-sdlc` the plugin links and the one the repository pins.

## 0.2.0

### Minor Changes

- a2a99c7: Four Checks over markdown: `markdown-budget` holds the files a glob matches to line and byte budgets, `markdown-refs` fails a relative link or heading anchor that does not resolve, `temporal-language` fails a changelog phrase in a durable document, and `decision-records` holds the decision records to numbers without a gap, a title and an allowed status.
- 8b6da18: The `file-size-ratchet` and `comment-budget` Checks, and `dw-sdlc gate --update-baseline`, which records a Ratchet's baseline where there is none and otherwise only tightens it.

## 0.1.0

### Minor Changes

- f3487cd: The first release: the `dw-sdlc` bin with `dw-sdlc gate`, and the config resolver with its JSON Schema, as JavaScript.
