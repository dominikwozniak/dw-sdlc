---
status: accepted
---

# One CLI on PATH for both plugins, and a Skill frame copied into each skill

Eleven skills across `sdlc` and `sdlc-sessions` repeat the same blocks: the `Next:` line, who invoked the
skill, exit 2, a guard's refusal, the dev's command, domain glosses. They also run the CLI as
`node "${CLAUDE_PLUGIN_ROOT}/dw-sdlc/src/cli.ts"` 32 times. Each plugin installs its own copy of the
package, so the two can differ in version.

- **One CLI.** Only `sdlc` ships `bin/dw-sdlc`, on the Bash tool's `PATH` while the plugin is enabled.
  `sdlc-sessions` carries no package and runs the CLI of `sdlc`, which it depends on. Skills, `next`
  steps and Briefs name bare `dw-sdlc`. `dw-sdlc doctor` warns when a global `dw-sdlc` shadows it.
- **Mechanical blocks in the CLI.** The CLI's answer carries the dev's command as a `by: "dev"` step, the
  closed list of `Next:` as `next`, exit 2 as `{ error, remedy, performed }`, and the refusal to start a
  session outside herdr, in a Worker or in a linked worktree.
- **The Skill frame.** The rest is written once in `plugins/skill-frame.md`. Each SKILL.md carries the
  sections it names between markers, and a test fails when a copy differs from the source.

## Considered Options

- One shared file each skill reads, or inlines with `!`, through `${CLAUDE_PLUGIN_ROOT}` or a
  `dw-sdlc` subcommand. Rejected: every branch of every skill needs the frame, so it belongs in the
  body. It would also hang each skill's load on `!` and `PATH`, and keep it out of review.
- Copies kept by hand. Rejected: they drift.
- A `bin/dw-sdlc` in each plugin. Rejected: two binaries of one name on `PATH`, the first wins, and its
  version may not be the one the skill expects.

## Consequences

A change to the frame is one edit and a run of the script that writes the copies. A skill's text in
review shows the frame it runs with. `sdlc-sessions` cannot run without `sdlc`, which its dependency
already says.

It supersedes nothing: ADR 0014 stays accepted, since the session skills still ship apart from `sdlc`.
The package ships in `sdlc` alone, where ADR 0014 has the doctor report a copy in `sdlc-sessions` too.
