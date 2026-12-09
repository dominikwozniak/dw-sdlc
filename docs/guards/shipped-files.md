# Shipped files

A file that has shipped, such as a database migration already on the default branch, is not edited
again: a change goes in a new file. `block-shipped-edits.sh` holds that for an agent. It is one of the
[guards](../../plugins/sdlc/README.md#guards).

## What it refuses

An `Edit`, `Write`, `MultiEdit` or `NotebookEdit` of a path that

- a glob in `guardrails.immutablePaths` selects, and
- exists on origin's default branch: `git cat-file -t origin/<default>:<path>` says `blob`.

The check is per file, never per folder. A new file, a file only on your branch and a file no glob
selects pass.

```json
{ "guardrails": { "immutablePaths": ["db/migrate/*", "**/schema.rb"] } }
```

```text
BLOCKED: Edit touches 'db/migrate/001_init.rb', which has shipped: it exists on origin/main and
'db/migrate/*' in guardrails.immutablePaths names it. A shipped file is never edited; add a new file
instead (for a database migration, generate a new one).
```

## The config key

- `guardrails.immutablePaths` is a list of globs, empty by default. A glob is read as an
  `envFiles` glob is: against the path from the repository root, `*` crossing `/`, a leading `**/`
  meaning any depth, no brace groups.
- The local layer may add globs and never remove one: a layer that drops a committed glob is dropped
  whole, and the guards run on the strictest set. That set keeps the globs the valid layers name.
- The default branch is `baseBranch`; under `auto` it is the branch `origin/HEAD` names. With no such
  ref, nothing counts as shipped and the edit passes.

## What it does not do

- `Read` and `Grep` are never refused: this is not an env-file rule, and `guardrails.envFiles.deny`
  stays as it is.
- A Bash write, `sed -i` or `>`, is out of scope: guards catch ordinary commands, not deliberate
  evasion ([ADR 0017](../adr/0017-guards-catch-ordinary-commands-not-deliberate-evasion.md)).
- It reads local objects only, so the answer is as fresh as the last `git fetch`, as the
  branch-delete guard's is.
