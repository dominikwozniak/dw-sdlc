---
status: accepted
---

# `worker start` makes the worktree when the config names a setup

With `worktree.setup` in the config, `dw-sdlc worker start` makes the Worker's worktree, copies in what
`.worktreeinclude` names and runs the setup there before it starts Claude Code. With no setup, Claude Code
makes the worktree from its `--worktree` flag.

A repository can link its skills into `node_modules` on install, so in a fresh worktree they do not exist when
Claude Code reads its first message, and a Brief that opens with one is refused as an unknown command. The
setup has to run between the worktree and the session. Claude Code opens a worktree that stands at
`.claude/worktrees/<name>`, so the command makes it there, on the branch `worktree-<name>` and from the base
Claude Code would take.

## Consequences

- The command repeats what Claude Code does for a worktree it makes: the path, the branch, the base and the
  `.worktreeinclude` copy. A change there has to be followed here. It does not read Claude Code's
  `worktree.baseRef`: a Worker starts from origin's default branch.
- A failed setup starts no Worker. Its worktree stays, and the next start of that name moves it
  forward to origin's tip, unless it holds work of its own, and runs the setup again.
- A branch of the Worker's name with no worktree stops the start, where Claude Code would overwrite it. A
  locked worktree stops it too: a live session works there, or its checkout was cut off.
- The setup is the one the main checkout's config names, as `worker.command` is, not the one on origin.
- The setup that passed is noted in the worktree's git directory, so the session start does not ask for it again.
- The start takes as long as the setup, with no time limit, as a Step of the Gate.

Rejected: a `worker.setup` key, a second name for what `worktree.setup` already holds; the setup in the
`SessionStart` hook, which would install in every session of a linked worktree and could not stop a Worker
whose setup fails; and a `WorktreeCreate` hook, which replaces Claude Code's worktree for every session.
