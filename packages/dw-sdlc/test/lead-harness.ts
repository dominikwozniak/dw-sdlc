// The seam of the `lead start` tests: the bin spawned on a throwaway repository with the fake `hc` and
// `herdr-app` and the fake `gh` first on PATH, reading the calls each logged, the exit code and the output.

import { delimiter, join } from "node:path"

import { commit, git, repo, runBin, scratch, write } from "./harness.ts"
import { fakeHerdr, layout, type Scenario, type Table, terminal } from "./hc-harness.ts"
import { fakeGh, type Response } from "./pr-harness.ts"

export const CALLER = "t1"
export const SPACE = "sp73c299c33da8b7774dfa6d430511aee5"
export const NAME = "lead-326-unreadable-payload"
export const TITLE = "Unreadable payload makes the parser crash"

/** A caller in a herdr space, a free `hc run` that answers `t7`, and a Lead that took its first message. */
export function scenario(got: Parameters<typeof terminal>[1] = {}): { hc: Table; "herdr-app": Table } {
  return {
    hc: {
      [`get ${CALLER}`]: terminal(CALLER, { labels: { "herdr.space": SPACE, "herdr.tab": "tb1" } }),
      run: terminal("t7", { name: NAME, parent: CALLER }),
      "get t7": terminal("t7", { name: NAME, parent: CALLER, status: "done", ...got }),
      read: { stdout: "" }
    },
    "herdr-app": { ls: layout({ tb9: ["t7"] }), "do tab.rename": { stdout: "{}" } }
  }
}

/** `gh issue view` answering `title`. */
export function issue(title: string = TITLE): Record<string, Response> {
  return { "issue view": { stdout: JSON.stringify({ title }) } }
}

type Over = { files?: object; root?: string; env?: NodeJS.ProcessEnv; gh?: Record<string, Response> }

/** `dw-sdlc lead start <args>` from `root`, a repository holding `files` unless given. */
export function start(args: string[], scene: Scenario, over: Over = {}) {
  const herdr = fakeHerdr(scene, CALLER)
  const gh = fakeGh({ commands: over.gh ?? issue() })
  const root = over.root ?? repo({ files: { ...over.files } })
  // Each fake puts its folder first on the machine's PATH; both folders go first, then the machine's.
  const path = [herdr.env.PATH?.split(delimiter)[0], gh.env.PATH].join(delimiter)
  const run = runBin(["lead", "start", ...args], root, { ...herdr.env, ...gh.env, PATH: path, ...over.env })
  return { ...run, root, hc: herdr.hcCalls(), app: herdr.appCalls(), gh: gh.calls() }
}

/** The `hc run` call a start makes, `command` the program before the first message. */
export function runCall(
  root: string,
  prompt: string,
  { name = NAME, command = ["claude"], space = true } = {}
): string[] {
  return [
    "run",
    "--bg",
    "--json",
    "--name",
    name,
    "--label",
    "role=lead",
    ...(space ? ["--label", `herdr.space=${SPACE}`] : []),
    "--outlive-parent",
    "--cwd",
    root,
    "--",
    ...command,
    prompt
  ]
}

/** A main checkout with a commit, and a linked worktree of it. */
export function linkedWorktree(): { main: string; linked: string } {
  const main = repo()
  write(join(main, "README.md"), "x\n")
  git(main, "add", "README.md")
  commit(main, "-m", "init")
  const linked = join(scratch("linked"), "wt")
  git(main, "worktree", "add", "-q", linked, "-b", "feature")
  return { main, linked }
}
