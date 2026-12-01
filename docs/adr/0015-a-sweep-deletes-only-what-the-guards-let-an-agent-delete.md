---
status: accepted
---

# A Sweep deletes only what the guards let an agent delete by hand

Finished work leaves worktrees, Landed branches and Workers' terminals behind, and no session owns their
removal: a Worker cannot remove the worktree it runs in, a Lead leaves its Workers' to the dev, and the
guards judge each delete as a command of its own. `dw-sdlc sweep` removes them on the dev's word, from the
main checkout only, within the bounds a guard keeps: never `--force`, a branch only when it is Landed,
nothing on the remote, a Claude Code lock only when the process that took it is gone, and a terminal only
of a Worker the sweeping session started. It judges each worktree whole before it touches its terminal, so
a Worker is never stopped beside work it could still commit. What it keeps it names, with the reason and
the command the dev would run. Landed branch has two implementations, the guard's in bash and the
package's in TypeScript, held to one meaning by a table of scenarios both test suites read, a faked `gh`
among them.

Both read the local objects first: the tip on the base, or a base commit since the fork holding the tip's
tree or the patch-id of its whole diff. A squash onto a base that changed one of the branch's files after
the fork leaves neither, so when the objects say no, both ask `gh` for a merged pull request of origin
whose head is the tip, and count it only when its merge commit is on the base here. No answer is no
Landed: `gh` absent, failing, past 10 seconds, or naming no such pull request keeps the branch.

## Considered Options

A trusted path that forces once its own checks pass is rejected: the command would become the way round a
refusal, and the guard would stop being the one boundary. A guard that asks the package whether a branch
is Landed is rejected, since it starts Node on every forced delete; a package that calls the plugin's bash
is rejected, since the package ships to npm without the hooks. A sweep from a linked worktree is refused,
because git run inside the command is out of sight of Claude Code's worktree isolation.

Local checks for the squash onto a moved base were tried and rejected: the branch's files equal at the
base tip or at any base commit since the fork, and `git merge-tree` of the branch onto the base adding
nothing. Each fails once the base changes the same file again. Asking GitHub first is rejected too: a
network call for every delete the objects already prove.

## Consequences

A dirty worktree, a scratch one included, still needs the dev's `--force`. The sweep spans the whole
repository, so it removes what other sessions left; that is safe only because each thing it removes holds
nothing to lose, and a live lock or another session's terminal keeps it off work in progress.

A branch goes with `git branch -D`, the one delete the guard lets an agent make, and `-D` takes no
expected tip. The Sweep reads the tip right before the delete and deletes only a branch still at the
commit it judged Landed, which leaves a window of one git call. A commit made to the branch inside that
window is lost from the branch, which no longer exists to hold it. `git update-ref -d`, which names the tip it
expects, closes the window, and the guard refuses it. The Sweep does not use what the guard refuses.

A forced delete the objects cannot prove waits on GitHub, up to 10 seconds for all its branches, inside the guard's hook,
whose own limit is 30: past that limit Claude Code would run the command unjudged, so the guard stops `gh`
first. The pull request rule trusts what `gh` on `PATH` answers, as every guard trusts the tools it runs;
the merge commit must still be a local commit on the base, so a base fetched before the merge refuses until
`git fetch`, as the local checks do.
