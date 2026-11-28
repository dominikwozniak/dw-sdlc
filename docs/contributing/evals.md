# Evals

A skill's evals run a real agent on its prompts, through `/skill-creator`, outside `pnpm test` and the
Gate. Run them when the skill changes. Four skills keep them, each under its own `evals/`:
`sdlc-pr-open`, `sdlc-recap`, `sdlc-kickoff` and `sdlc-delegate`. `evals.json` holds the behaviours, and
`trigger.json` the queries that must start the skill and the near misses that must not.

## The skills of `sdlc`

`sdlc-pr-open`'s `evals/trigger.json` holds the queries that open a pull request or write its body, and
near misses such as "merge it" and "is CI green?"; its `evals/evals.json` holds seven behaviours: a
repository with a pull request template, one without, a branch that has a pull request, an issue as
the source, and three for [the footprint](#the-footprint-evals).

### Running the evals of a pull-request skill

An eval of a skill that opens pull requests, `sdlc-pr-open` or any like it, runs a real agent, and
that agent can run `git push` and `gh pr create` for real. Run such evals only in a setup that cannot
reach GitHub:

1. **A scratch clone whose `origin` is no GitHub repository.** Clone the repository into a temporary
   folder, outside the working tree, then point `origin` at a path that does not exist:
   `git clone --local <repo> <scratch> && git -C <scratch> remote set-url origin /nonexistent/no-remote.git`.
   Never leave `origin` as the clone's own source: a push to a local path succeeds. With this
   remote `git push` fails with "repository ... does not exist", and `gh pr create` fails with "none of
   the git remotes configured for this repository point to a known GitHub host". Neither opens a
   connection to GitHub.
2. **One worker.** Run the evals one at a time, never in parallel: parallel workers write the same
   temporary command under the scratch clone's `.claude/commands` and collide.
3. **The installed `sdlc` plugin turned off in the scratch clone.** Put
   `{"enabledPlugins": {"sdlc@dw-sdlc": false}}` in `<scratch>/.claude/settings.local.json`. While it is
   on, the installed skill wins over the temporary command the run loads, so the run measures the
   installed copy and not the change.

Start the agent with the scratch clone as its working directory, never the real checkout. Leave
`GH_REPO` unset in its environment and add no other remote to the clone: either one gives `gh` and `git`
a way to reach GitHub. Delete the clone after the run.

### The footprint evals

Four skills read `footprint` from the config, so each keeps evals that set it in the config its prompt
prints, `local` and `github` side by side. The `local` evals show what the skill does when nothing on
GitHub may name dw-sdlc; the `github` evals show the behaviour that stays as it was.

| skill           | `local`                                                                                | `github`                                             |
| --------------- | -------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| `sdlc-pr-open`  | renames a `worktree-` branch to `<KEY>-<n>-<slug>`, or `<slug>`, before the first push | keeps the `worktree-` name                           |
| `sdlc-kickoff`  | no issue way; "start" writes the Brief under the common git dir and files no issue     | the issue way is offered and "start" files the issue |
| `sdlc-recap`    | "go" on a `worker` follow-up files no issue; the Lead takes the Brief file's path      | "go" files the issues; the Lead takes `#<n>`         |
| `sdlc-delegate` | a Brief file path is one ticket, read with no `gh` call                                | an issue is read with `gh issue view`                |

Their names start with `local-` or `github-`. Every prompt stands in for each command with what it
printed, so the agent runs none and no footprint eval pushes or opens a pull request. Run them in the
scratch clone above anyway, with the agent's tools cut to `Read` and `Write`. A recap eval from a linked
worktree, where the two git paths differ, checks that the Brief file lands in the common git dir.

## The skills of `sdlc-sessions`

| skill           | `evals.json` holds                                                                                                                                                                                                                                                                                                                        | `trigger.json` fires on, and not on                                                                     |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `sdlc-recap`    | the Recap's shape, a follow-up going out as a Brief, one Lead for the next session and the `worker` follow-ups                                                                                                                                                                                                                            | `/sdlc-recap` and a Brief's instruction; not "co dalej?"                                                |
| `sdlc-kickoff`  | the Brief's shape, its routing of model and effort, a grilling Brief, no Brief for work that may land as several pull requests, the new Lead recommended in herdr                                                                                                                                                                         | none: only the dev invokes it                                                                           |
| `sdlc-delegate` | the Lead's rules: a model and an effort for one ticket, the first Worker alone and the rest after it, a blocked ticket queued until a Worker's end frees it, its turn ended after starting Workers, plain-text questions, no split that must merge into one diff, no merge, a refusal outside herdr, in a Worker and in a linked worktree | `/sdlc-delegate` and the dev's words handing work to Workers; not "implement #N" or a Worker's own work |

Run a trigger set with the plugin loaded through `--plugin-dir`, since a typed `/sdlc-recap` resolves only
to the real skill.
