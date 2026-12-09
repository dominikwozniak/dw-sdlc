# Inside the sdlc plugin

What sits under `plugins/sdlc/` and how its tests hold it, for someone changing the plugin. What each
part does for a user is in the [plugin README](../../plugins/sdlc/README.md).

## Layout

Paths are relative to `plugins/sdlc/`.

| path                                                 | what it is                                                                                                                                                                                    |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.claude-plugin/plugin.json`                         | the manifest; its `hooks` key wires each hook to its event                                                                                                                                    |
| `hooks/lib.sh`                                       | the library every guard sources: payload reader, git helpers, refusal, config lookup                                                                                                          |
| `hooks/lib-lines.sh`                                 | the line scanners: heredoc openers and bodies, continuation lines                                                                                                                             |
| `hooks/lib-text.sh`                                  | the text scanners: the one quote walker every scanner reads, the top-level cut, substitutions, plain words                                                                                    |
| `hooks/lib-live.sh`                                  | the live-quote readers: a quote handed to a shell, ended where the outer shell ends it                                                                                                        |
| `hooks/lib-mask.sh`                                  | the quote mask: separators inside a quote made text                                                                                                                                           |
| `hooks/lib-words.sh`                                 | the word readers: shell words, the two readers of the [launcher table](bash-guard.md#the-command-position), the boundary                                                                      |
| `hooks/lib-git.sh`                                   | the git readers: a verb and its options, a push and its targets, the current branch; the path helpers of the file guards                                                                      |
| `hooks/schema.jq`, `hooks/config.jq`                 | the config contract in jq: schema validation and the local-over-committed-over-inferred merge, as `src/agentic-config.ts` does                                                                |
| `hooks/bash-guard.sh`                                | the dispatcher, below                                                                                                                                                                         |
| `hooks/block-shipped-edits.sh`                       | the `PreToolUse` guard on the four edit tools; it reads `guardrails.immutablePaths` and asks git whether the path is on origin's default branch ([Shipped files](../guards/shipped-files.md)) |
| `hooks/doc-refs-report.sh`                           | the `PostToolUse` hook that runs the `markdown-refs` and `agents-map` Checks after a call that may break a reference                                                                          |
| `hooks/<guard>.sh`                                   | one guard each, as the README's [Guards](../../plugins/sdlc/README.md#guards) lists                                                                                                           |
| `hooks/session-start.sh`, `hooks/references-sync.sh` | the two `SessionStart` hooks                                                                                                                                                                  |
| `hooks/worker-resume.sh`                             | the `UserPromptSubmit` hook: runs `dw-sdlc worker resume`, which clears a resumed Worker's `done` or `park` verdict                                                                           |
| `hooks/rtk-rewrite.sh`                               | no guard: it rewrites a command through `rtk` to trim its output                                                                                                                              |
| `hooks/commit-msg.sh`                                | a git hook, not a Claude Code one                                                                                                                                                             |
| `bin/dw-sdlc`                                        | the package CLI, which Claude Code puts on the Bash tool's `PATH`: the one `dw-sdlc` both plugins' skills run                                                                                 |
| `dw-sdlc`                                            | a link to `packages/dw-sdlc`, the package the hooks and skills run; `claude plugin install` copies it as a real directory                                                                     |
| `skills/sdlc-<name>/`                                | the seven skills, each carrying the [Skill frame](#the-skill-frame) sections it needs                                                                                                         |
| `evals/`                                             | the trigger eval suite of `sdlc-research`, one case a directory, read by `claude plugin eval` ([Evals](evals.md))                                                                             |
| `test/`                                              | the hook tests, mirroring `hooks/`, and the manifest's                                                                                                                                        |

The dispatcher reads stdin once, drops heredoc bodies once but for the substitutions an unquoted one
runs, and spawns each guard only when the command could trip it. A payload it cannot read, not JSON
or holding U+0001 (the byte its reader splits fields on), is refused with exit 2 and a message saying
why, since no guard could judge it. A refusal from one guard ends the chain; an ask waits for every
guard, so a later refusal still wins.

Inside the `dw-sdlc` link, `src/cli.ts` is the bin and each subcommand is a module under
`src/commands/`. A command that cannot run throws the `CannotRun` of `src/cannot-run.ts`, which the bin
alone prints and turns into exit 2: the line `dw-sdlc <command>: <problem> — <remedy>`, or, for a command
that takes `--json` and was given it, `{ error, remedy, performed }` on stdout, with no `next`. `performed`
lists what the call ran before it stopped and is empty when it ran nothing. The Gate reports a Check's `CannotRun`, an unknown Check and an invalid
config as failures of its report instead, exit 2 as well. `src/git.ts` runs the package's git commands from the directory each names,
never in the repository a git hook's `GIT_DIR` names, and words what went wrong in git's own line; only the
doctor's `git config --global` and the patch-id pipeline of `src/landed.ts` run outside it. `src/agentic-config.ts` resolves the layers, `src/json-schema.ts` is the
dependency-free schema validator, and `src/pr/` holds the read and the decision of the Ship script.
A command a skill calls answers `next` under `--json`, the Next steps of `src/next-step.ts` in order, each
the agent's or the dev's, and its plain answer ends with them. A skill follows them and keeps only the
calls the CLI cannot make ([ADR 0035](../adr/0035-a-skill-follows-its-commands-next-steps-the-cli-holds-every-mechanical-one.md)).
For References, `src/references-key.ts` parses `.ai/references.json`, `src/pins.ts` resolves a ref's
`{name}`, `src/router-block.ts` writes the Router's block, and `templates/router.md` is the Router the
setup writes. The schemas are under `config/`.

## Tests

`pnpm test` runs every test on `node:test`, a file per process, as part of `pnpm check`. jq is a hard
requirement: without it the harness fails loudly instead of passing empty.

| test                                  | holds                                                                                                                                                                                                    |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `test/hooks/<guard>.test.ts`          | each guard, spawned on the real stdin payload, its exit code and verdict; `test/harness.ts` is the shared part, and every input is built in a scratch directory                                          |
| `test/hooks/config.test.ts`           | the jq copy of the config contract, `lib.sh` against the package's resolver on the same cases                                                                                                            |
| `test/hooks/command-position.test.ts` | every rule through the dispatcher, bare and behind each launcher family                                                                                                                                  |
| `test/hooks/lib.test.ts`              | the word reader and the boundary to every launcher spelling                                                                                                                                              |
| `test/hooks/references-sync.test.ts`  | the Sync hook on a `SessionStart` payload; `test/references-harness.ts` spawns it as Claude Code does, on the package's harness, which builds throwaway repositories apart from the machine's git config |
| `test/manifest.test.ts`               | the manifest against the tree, below                                                                                                                                                                     |
| `test/skill-lines.test.ts`            | each bare `dw-sdlc` line a SKILL.md of either plugin and the Brief template run, against the bin's `--help`                                                                                              |
| `test/bin.test.ts`                    | `bin/dw-sdlc` as the Bash tool runs it: found by name on `PATH`, argv, streams and exit code passed through                                                                                              |
| `test/skill-frame.test.ts`            | the Skill frame's render and its script, on a throwaway source                                                                                                                                           |

The manifest test holds:

- each hook script wired to its event and matcher, run by the dispatcher or left to git;
- each skill under its name, with every plugin path it runs on disk, and left for the user to invoke,
  but four: `sdlc-pr-open`, whose description triggers on opening a pull request and writing its
  body, `sdlc-pr-ship` and `sdlc-sweep`, which hold the model to a Brief or the dev's "go", and
  `sdlc-research`, whose description holds the model to the dev's ask for subagents in so many words;
- `sdlc-research` setting no `model` and no `context: fork` in its frontmatter, its answer ending with
  the decisions to grill, its closed `Next:` list in order, the load of
  `grilling` and `domain-modeling` on the dev's grilling ask and no mention of `grill-with-docs`, and
  [ADR 0032](../adr/0032-sdlc-research-hands-its-decisions-to-grilling.md) on the hand-off;
- each skill carrying the [Skill frame](#the-skill-frame) block of the sections it needs, equal to the source's;
- `sdlc-sweep` running bare `dw-sdlc` and never a kept item's command;
- each subagent under its name, at medium effort on the session's model, with no tool that edits a file;
- the link to the package, and the marketplace listing this plugin at the manifest's version.

The commands' tests sit beside the package's code, in its `test/commands/`: `setup`, `doctor` and
`config`, `references-sync.test.ts`, which drives the Sync against upstreams served over `file://`, and
`references-setup.test.ts`, the setup with `--root`. `test/references-key.test.ts` runs one case list
through the file's parser and its schema.

## Inside sdlc-sessions

What sits under `plugins/sdlc-sessions/`, relative to it. What each part does for a user is in the
[plugin README](../../plugins/sdlc-sessions/README.md).

| path                         | what it is                                                                                              |
| ---------------------------- | ------------------------------------------------------------------------------------------------------- |
| `.claude-plugin/plugin.json` | the manifest; `sdlc` under `dependencies`, no hook of its own                                           |
| `skills/sdlc-<name>/`        | the four skills, each carrying the [Skill frame](#the-skill-frame) sections it needs                    |
| `templates/brief.md`         | the one Brief template every skill that writes a Brief reads                                            |
| `test/`                      | the manifest test: the skills, the frame blocks, the template, and no copy of the package and no `bin/` |

The plugin carries no package and no `bin/`. Its skills run the `dw-sdlc` of `sdlc` on the Bash tool's
`PATH`, and its dependency on `sdlc` brings that plugin with it
([ADR 0033](../adr/0033-one-cli-on-path-for-both-plugins-and-a-skill-frame-copied-into-each-skill.md)).
`dw-sdlc doctor` warns on its `bin` line when another `dw-sdlc` comes first on `PATH`.

## The Skill frame

What every skill of both plugins says the same way, written once in
[`plugins/skill-frame.md`](../../plugins/skill-frame.md): who invoked the skill, the shape of the `Next:`
line, what exit 2 means, a guard's refusal, a dev's step and the domain words the skills gloss. The file
sits outside both plugin directories, so only its copies ship.

- A SKILL.md carries the sections it needs between `<!-- skill-frame:start <section>,<section> -->` and
  `<!-- skill-frame:end -->`, in the order the marker names them. A skill with no `Next:` line leaves `next`
  out.
- `pnpm skill-frame:write` runs `plugins/skill-frame.ts`, which writes every block of both plugins from the
  source. A copy is never edited by hand.
- The manifest test of each plugin fails on a block that differs from the sections it names and on a
  section the source lacks; `test/skill-frame.test.ts` holds the render and the script.
- A skill writes its own rule only where it departs from the frame, and uses a word bare once the frame's
  `words` section glosses it.
