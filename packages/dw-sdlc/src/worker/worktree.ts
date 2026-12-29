// The worktree `worker start` makes when the config names `worktree.setup`: at the path and on the branch
// Claude Code's `--worktree <name>` would use, which opens a worktree that stands, so the setup runs before
// the first message. docs/adr/0039 says why the command makes it.

import { cpSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { CannotRun } from "../cannot-run.ts"
import { asked, git, must } from "../git.ts"
import { holdingSignals, type Ran, runCommand } from "../run-command.ts"
import { shellLine } from "../shell-line.ts"
import { worktreesOf } from "../sweep-trees.ts"
import { defaultBranch } from "./origin.ts"

/** The folder Claude Code keeps its worktrees in. */
const TREES = ".claude/worktrees/"
/** The file in a worktree's git directory that holds the setup that passed there; session-start.sh reads it. */
const SETUP_FILE = "dw-sdlc-setup"

type Performed = { action: string; command: string; ok: boolean; output?: string[] }

/** The commit-ish Claude Code branches a worktree from: origin's default branch, else the checkout's HEAD. */
function baseOf(root: string, baseBranch: string): string {
  const branch = defaultBranch(root, baseBranch)
  const ref = `refs/remotes/origin/${branch}`
  return branch !== undefined && asked(root, ["rev-parse", "--verify", "-q", ref]) !== undefined ? ref : "HEAD"
}

/**
 * Copies into `tree` the files of `root` that `.worktreeinclude` names and git ignores, as Claude Code does
 * for a worktree it makes itself; a file already there stays.
 */
function copyIncluded(root: string, tree: string): void {
  const include = join(root, ".worktreeinclude")
  const named = asked(root, ["ls-files", "-z", "-o", "-i", `--exclude-from=${include}`], { raw: true })
  if (named === undefined || named === "") {
    return
  }
  const ignored = asked(root, ["check-ignore", "-z", "--stdin"], { input: named, raw: true }) ?? ""
  for (const file of ignored.split("\0")) {
    // git lists a repository nested in this one as its folder, with a slash at the end.
    if (file !== "" && !file.endsWith("/") && !file.startsWith(TREES)) {
      cpSync(join(root, file), join(tree, file), { force: false, verbatimSymlinks: true })
    }
  }
}

/** Makes the worktree at `tree` on its branch; a branch of that name stops the command, for it may hold work. */
function add(root: string, tree: string, name: string, baseBranch: string): Performed {
  const args = ["worktree", "add", "--quiet", "--no-track", "-b", `worktree-${name}`, tree, baseOf(root, baseBranch)]
  const added = git(root, args)
  if ("error" in added) {
    throw new CannotRun(
      `the Worker's worktree could not be made: ${added.said}`,
      "start the Worker under another --name, or remove what an earlier one left with /sdlc-sweep"
    )
  }
  return { action: "git worktree add", command: shellLine(["git", ...args]), ok: true }
}

/** What stops the start when `command` did not pass in `tree`: how it ended, and its last lines. */
function failed(tree: string, command: string, { detail, tail }: Ran, performed: Performed[]): CannotRun {
  const output = tail ?? []
  return new CannotRun(
    `worktree.setup failed in ${tree}: \`${command}\` ${detail ?? "did not pass"}`,
    "fix it, then start the Worker again: the worktree stays, and its setup runs again",
    {
      ...(output.length === 0 ? {} : { after: `\n${output.join("\n")}` }),
      performed: [...performed, { action: "worktree.setup", command, ok: false, output }]
    }
  )
}

/**
 * Makes the worktree of the Worker `name`, unless an earlier start left it, and runs the `setup` commands in
 * it, in order. Throws `CannotRun` at the first that fails, with its output.
 */
export async function prepareWorktree(root: string, name: string, setup: string[], baseBranch: string): Promise<void> {
  const tree = join(root, TREES, name)
  const performed: Performed[] = []
  if (!worktreesOf(root).some(({ path, prunable }) => path === tree && !prunable)) {
    performed.push(add(root, tree, name, baseBranch))
  }
  copyIncluded(root, tree)
  await holdingSignals(async () => {
    for (const command of setup) {
      const ran = await runCommand(command, tree, "capture")
      if (ran.status !== "pass") {
        throw failed(tree, command, ran, performed)
      }
      performed.push({ action: "worktree.setup", command, ok: true })
    }
  })
  writeFileSync(
    must(tree, ["rev-parse", "--path-format=absolute", "--git-path", SETUP_FILE]),
    `${JSON.stringify(setup)}\n`
  )
}
