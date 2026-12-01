# Evals

Two routes run a real agent on prompts, both outside `pnpm test`, the Gate and CI. Run them when the
skill changes.

- **`/skill-creator`.** Five skills keep their evals this way, each under its own `evals/`:
  `sdlc-pr-open`, `sdlc-pr-review`, `sdlc-recap`, `sdlc-kickoff` and `sdlc-delegate`. `evals.json` holds the behaviours, and
  `trigger.json` the queries that must start the skill and the near misses that must not.
- **`claude plugin eval`.** The first suite of this kind, [the `sdlc-research` trigger suite](#the-claude-plugin-eval-route),
  lives in the plugin's own `evals/` directory.

## The `claude plugin eval` route

`plugins/sdlc/evals/` is the default eval directory of the `sdlc` plugin, so the plain command finds it:
no `--eval-dir`, no `experimental.evals` key in the manifest. Each case is a directory with a
`prompt.md` and a `graders/` folder; the case name is the directory name.

The suite proves that `sdlc-research` loads on the dev's research ask and stays quiet on near misses. It
checks the trigger only, never the answer's ending or the `grilling` load.

| case                            | prompt                                                   | `sdlc-research` is called |
| ------------------------------- | -------------------------------------------------------- | ------------------------- |
| `research-english`              | many independent subagents, no implementation, a summary | at least once             |
| `research-polish`               | the same ask in Polish                                   | at least once             |
| `research-with-grilling`        | the ask, then "grill me on the decisions"                | at least once             |
| `near-plain-question`           | a question with no request for subagents                 | never                     |
| `near-zbadaj-without-subagents` | "zbadaj X" with no subagents                             | never                     |
| `near-findings-file`            | research written to a findings file in the repository    | never                     |

Each case holds one `tool_used` grader on the `Skill` tool. Its `input_match` accepts `sdlc-research`
with or without the `sdlc:` prefix. A near miss sets `min: 0`, `max: 0` and `arm: both`. The file near
miss shows only that `sdlc-research` stays quiet: `/research` is not loaded in the run, so it cannot show
`/research` winning.

A run loads only the `sdlc` plugin, in an empty working directory, with the `Skill` tool alone. No
prompt names the skill, and none comes from a transcript of the dev.

### Running the suite

From the plugin directory, with `--ablation none`, since a `Skill` grader is scored only there:

```bash
cd plugins/sdlc
claude plugin eval . --ablation none --threshold 1.0
```

The default is 3 runs per case, so the suite makes 18 real model calls, each counted against the plan's
usage or the API bill; a full run costs about $1.40 and takes about 3 minutes. `--case <name> --runs 1`
runs one case once while a prompt is being worded.

A positive case ends with `error: exit 1: Reached maximum number of turns (3)`: the run stops
at its turn limit after the skill loads. The grader has already scored the `Skill` call, so the case
still passes. The run writes `evals/results/`, which is never
committed, and publishes its report to claude.ai, private to the dev, unless `--no-publish` is set.

Every case must pass at the threshold of 1.0. A case that fails by noise gets reworded, never a lower
threshold.

## The skills of `sdlc`

`sdlc-pr-open`'s `evals/trigger.json` holds the queries that open a pull request or write its body, and
near misses such as "merge it" and "is CI green?"; its `evals/evals.json` holds seven behaviours: a
repository with a pull request template, one without, a branch that has a pull request, an issue as
the source, and three for [the footprint](#the-footprint-evals).

`sdlc-pr-review`'s `evals/trigger.json` holds the slash forms and a Brief's instruction that must start
it, and near misses such as "review this", "merge it" and a branch with no pull request; its
`evals/evals.json` holds thirteen behaviours: a full review's report and choice, the two stages of the
lenses with fresh eyes, a re-check that resolves its own thread, a `crit` row, another author's pull
request, a red Gate after a fix, a call from a Brief, a head already reviewed, a bad argument, the
arguments that become flags, a light review, a clean review, and the post with the answer. Each prompt
holds the output of every command, since the run has no shell. Where the skill spawns a subagent or asks
the dev, the prompt has the run write the lens prompt or the question to a file. A case that edits or
reads files names them in `files`, from the skill root: `evals/files/` holds a small checkout.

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
GitHub may name dw-sdlc; the `github` evals show the default behaviour.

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
