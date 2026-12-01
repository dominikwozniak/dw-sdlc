# dw-sdlc

Claude Code tooling that holds my agentic workflow where the engineering skills leave it loose:
guards on every tool call, a Gate that proves a change, and the road from a pull request to merged.

## Language

### Guards

**Guard**:
One hook that judges a tool call and answers with a verdict, before the call runs or, for a flag only, after it. A Check judges the tree.
_Avoid_: rule

**Dispatcher**:
The guard that reads a shell command once and runs only the guards it could trip; the first deny ends it, and a deny wins over an ask.

**Verdict**:
A guard's answer to a tool call: deny, ask or pass.
_Avoid_: result, decision

**Known limit**:
A way past a guard only a deliberate evasion writes: listed, not caught.

**Scan**:
The command text the guards judge: heredoc bodies dropped but for the substitutions an unquoted one
runs and the body a shell reads as its script, continuation lines joined.

**Command position**:
Where the shell reads a command, not an argument: a line start, indented or not, after a separator,
in a subshell or a substitution, or behind a launcher. A guard judges a command only there.

**Launcher**:
A word that runs the command after it: `sudo`, `env`, `xargs`, `timeout`, `find -exec`, `bash -c`, a shell keyword
such as `then` or `do`. Its options are read with it, so the command behind stays in command position.

**Plain words**:
A command segment's shell words with the quotes gone and quoted prose dropped.

**Word walker**:
The one reader of a shell command the Bash guards share: it walks the Scan by its words to
find each Command position and the Plain words after it.
_Avoid_: parser

### Config

**Layer**:
One source of a repository's agent rules: inferred, committed or local, each winning over the one before.

**Inferred layer**:
The values read from the repository itself when no file sets them: the package manager from the lockfile
and the Gate command from the manifest's `check` script.

**Strictest set**:
The guardrails in force while any layer is invalid: every force push, env file, filtered check output
and commit on a protected branch refused, and master, main and production protected.

**Convention**:
The preset a commit subject follows: `ticket-key` (`[KEY-123] type: subject`) or `conventional`; a pattern wins.
_Avoid_: commit format, commit style

**Footprint**:
What dw-sdlc leaves on GitHub: under `github` its Gate mark, issues and branch names; under `local`
nothing.
_Avoid_: stealth mode

### Git and pull requests

**Lease push**:
A force push that names `--force-with-lease` or `--force-if-includes`, the one force form a guard lets through.
_Avoid_: safe force push

**Protected branch**:
A branch the agent never pushes to, forced or not, nor commits on if the repo says so; only a pull request changes it.

**Landed branch**:
A local branch whose work is on origin's base: its tip is there, or it changes something and a base commit since it
forked holds its tree or its whole diff's patch-id, as a squash merge leaves them. When the local objects show
neither, a merged pull request of origin whose head is its tip and whose merge commit is on the base makes it
Landed too; no answer from GitHub leaves it not Landed.
_Avoid_: merged branch (git's `--merged`)

**Sweep**:
The removal from this machine of what finished work leaves behind and holds nothing to lose: a Landed branch, a
clean worktree whose work has landed, and the terminal of a Worker the sweeping session started. What could
still hold work stays, for the dev to decide.
_Avoid_: clean (git's deletes untracked files), prune, cleanup, tidy

**Action**:
The one thing a pull request needs next, as the ship script decides it: performed by the script, handed
to the agent or left to the dev. Waiting and parking are Actions too.
_Avoid_: Step (a toolchain command the Gate runs), Verdict, GitHub Actions (the CI)

**CI limit**:
The number of heads in a row whose CI failed after which the Ship script parks, and the next step is the dev's.
_Avoid_: retry limit, fix limit

**Ship script**:
The command that drives one pull request to merged: it decides each Action and performs the ones it owns.
_Avoid_: autopilot, babysitter, land (a Landed branch is a local one)

**Review**:
A reading of a pull request's changes before the merge, by the review skill or the dev, that reports Findings.
_Avoid_: approval (a person's verdict on GitHub), code review (the skill that may carry one out)

**Finding**:
What a Review reports that holds the merge, citing `file:line`: a concrete harm the pull request's own
changes cause, a doc or Primitive summary they make false, a miss against the spec, a bug fix without
its regression test, or a broken rule of the Coding standards. A Review with none is clean. A Finding
left open is a review thread, which holds the merge.
_Avoid_: nit, smell (a judgement call the agent may decline), issue (a GitHub Issue)

**Lens**:
One fresh reader in a Review, handed the change and one question.

**Review level**:
How many Lenses a Review spends: `light`, `standard` or `deep`.

**Re-check**:
A Review of only the commits since the last Review of the same pull request.

**Coding standards**:
The judgement-call rules a Review holds a change to, in `CODING_STANDARDS.md`. A mechanical rule is a
Check instead.
_Avoid_: review checklist, rules

### Sessions

**Lead**:
The session that cuts the dev's work into Briefs, hands each to a Worker and answers the dev for all of them;
it writes no code until the dev says otherwise.
_Avoid_: orchestrator (the skill understands it and answers with Lead)

**Worker**:
A session that carries one Brief to its end itself, reporting to its Lead when it has one; it starts no other session.
_Avoid_: subagent (a helper inside one session), child, agent

**Delegation**:
The tickets one Lead hands to Workers, from its first plan to the combined Recap. A ticket in it is
started, ready, queued behind another or skipped; a started one is in flight until its Worker's Recap
reports its end.
_Avoid_: batch, plan (the plan is what the Lead shows the dev)

**Brief**:
What a Worker starts from: the goal, a pointer to its source rather than a retelling, what it may write,
what it must not do, the proof it is done, where it reports, and the model and effort it runs on.
_Avoid_: prompt, task, handoff (carries the conversation; a Brief points at a source)

**Start line**:
What the dev pastes to start a Worker or a Lead in a session of its own: a shell command, its Brief or first
message quoted, or that message and a session name.

**Way out**:
One of the three ways a session kicking off new work hands its Brief on: a new Lead, an issue, a start line.

**Recap**:
What a session tells a dev who did not follow it: where its work stands in Action words, what happened, what
it decided alone, whether it can close, its questions, follow-ups and next session. A Worker reports to its Lead with one.
_Avoid_: status report, handoff (context for the next agent)

### Gate

**Check**:
One unit that judges the state of the working tree and answers with an exit code, a line naming the
remedy and, on request, machine-readable output: a module the package ships or a repository's own script.
_Avoid_: Step (a toolchain command), rule, test (proves behaviour)

**Step**:
One toolchain command the Gate runs before its Checks, such as lint or the tests; the first to fail ends the Gate.
_Avoid_: Check (which judges the tree and runs on after another fails), Next step (an entry of a command's answer)

**Gate**:
The Steps and then the Checks a change must pass, run by one command, locally and in CI.
_Avoid_: quality gate, CI (which runs it), lint

**Hint**:
One line a Step carries that names what to try when it fails.
_Avoid_: remedy (the line a Check prints)

**Disable directive**:
A comment that turns a lint rule or a type check off for the code it marks.

**Drift**:
A file a Step creates, changes or deletes while the Gate runs, such as a stale generated file; never an edit made before the run.

**Shared workflow**:
The one CI job that runs a repository's Gate, kept in a public repository so a private one of any owner
can call it.
_Avoid_: reusable workflow (GitHub's mechanism for it), Action (what a pull request needs next)

**CI unavailable**:
A GitHub Actions job that failed with no step run, as on a billing lock.

**Gate mark**:
A green Gate pinned to a head by `dw-sdlc gate --mark`; it may stand in for CI unavailable, or for CI itself
under `--without-ci`.

**Ratchet**:
A Check whose recorded baseline may only tighten: a number that never grows or a list of exceptions that only shrinks.
_Avoid_: threshold, budget (a fixed limit with no baseline)

**Primitive**:
The smallest unit of meaning a repository exposes to an agent: a module, a hook, a script, a config key,
a skill.
_Avoid_: component, feature

**Agent map**:
The file an agent reads first in a repository, `AGENTS.md`: where things live, the commands, and the
Task Router that sends a task to the one document it needs.
_Avoid_: instructions file, rules

### Distribution

**Engineering skills**:
The skills that plan, build and review the work, `mattpocock/skills` here. dw-sdlc runs beside them and replaces none.
_Avoid_: framework, base plugin

**Marketplace**:
The catalogue Claude Code installs plugins from.

**Plugin**:
One installable unit the marketplace lists: hooks and skills under one version.

**Skill frame**:
What every skill of the plugins says the same way, written once: who invoked it, how it ends, and the
words it glosses. Each skill carries a copy of the parts it needs.
_Avoid_: shared file, rules, preamble

**Next step**:
One thing a command's answer hands on, in order: an exact command, or one line of judgement on the
answer's data, marked as the agent's or the dev's.
_Avoid_: Step (a toolchain command the Gate runs), Action (what a pull request needs next), instruction

### Research

**Reference**:
A repository cloned on one machine so an agent reads how a problem was solved before. Read-only, never in history.
_Avoid_: vendored repo

**Router**:
The file an agent reads first under a repository's References: the rules for reading them and a
table of each one's `dir` and `when`.
_Avoid_: manifest, Task Router (the Agent map's table)

**Sync**:
Bringing every Reference a repository declares to its ref: a missing one cloned, an existing one moved.
_Avoid_: pull, update
