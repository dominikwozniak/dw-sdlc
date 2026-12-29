// The worktree `worker start` makes when the config names `worktree.setup`: at the path and on the branch
// Claude Code's `--worktree <name>` would use, which opens a worktree that stands, so the setup runs before
// the first message. docs/adr/0039 says why the command makes it.

import { cpSync, lstatSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { CannotRun } from "../cannot-run.ts"
import { SLOW_LIMIT_MS, TimedOut } from "../exec.ts"
import { asked, findRepository, git, type GitAnswer, must } from "../git.ts"
import { holdingSignals, type Ran, runCommand } from "../run-command.ts"
import { shellLine } from "../shell-line.ts"
import { forcedDelete, forcedRemoval, type Tree, unlockCommand, worktreesOf } from "../sweep-trees.ts"
import { lockVerdict } from "../worktree-lock.ts"
import { defaultBranch } from "./origin.ts"

/** The folder Claude Code keeps its worktrees in. */
const TREES = ".claude/worktrees/"
/** The file in a worktree's git directory that holds the setup that passed there, as JSON; session-start.sh compares it. */
const SETUP_FILE = "dw-sdlc-setup"

/** What a start ran before it went on or stopped, as `--json` lists it. */
export type Performed = { action: string; command: string; ok: boolean; output?: string[] }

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
    const copy = join(tree, file)
    if (
      file !== "" &&
      !file.endsWith("/") &&
      !file.startsWith(TREES) &&
      lstatSync(copy, { throwIfNoEntry: false }) === undefined
    ) {
      cpSync(join(root, file), copy, { verbatimSymlinks: true })
    }
  }
}

/** Makes the worktree at `tree` on its branch; a branch of that name stops the command, for it may hold work. */
function add(root: string, tree: string, name: string, base: string): Performed {
  const args = ["worktree", "add", "--quiet", "--no-track", "-b", `worktree-${name}`, tree, base]
  let added: GitAnswer
  try {
    added = git(root, args, { limitMs: SLOW_LIMIT_MS })
  } catch (error) {
    if (error instanceof TimedOut) {
      throw new CannotRun(
        `the Worker's worktree could not be made: ${error.message}`,
        `what it left is no whole checkout: the dev removes it with ${forcedRemoval(tree, true)} && ${forcedDelete(`worktree-${name}`)}`
      )
    }
    throw error
  }
  if ("error" in added) {
    throw new CannotRun(
      `the Worker's worktree could not be made: ${added.said}`,
      "start the Worker under another --name, or remove what an earlier one left with /sdlc-sweep"
    )
  }
  return { action: "git worktree add", command: shellLine(["git", ...args]), ok: true }
}

/**
 * Takes the worktree an earlier start left, moved forward to `base` where nothing in it stands in the way. A
 * lock stops the command: a live session works there, or git was cut off while it made the checkout.
 */
function reuse(root: string, { path, lock }: Tree, name: string, base: string): void {
  const verdict = lockVerdict(path, lock)
  if (verdict.state === "stays") {
    throw new CannotRun(
      `the worktree of ${name} is ${verdict.reason}`,
      "start the Worker under another --name; /sdlc-sweep says what holds the worktree"
    )
  }
  // git keeps the entry of a locked worktree whose folder is gone, and would answer there for the main checkout.
  if (realPath(findRepository(path) ?? "") !== realPath(path)) {
    throw new CannotRun(
      `git lists the worktree of ${name} at ${path}, which is no checkout`,
      `start the Worker under another --name; the dev drops the entry with ${unlockCommand(path)} && git worktree prune`
    )
  }
  let moved: GitAnswer
  try {
    moved = git(path, ["merge", "--ff-only", "--quiet", must(root, ["rev-parse", base])], { limitMs: SLOW_LIMIT_MS })
  } catch (error) {
    if (error instanceof TimedOut) {
      throw new CannotRun(
        `the worktree of ${name} could not be moved to origin's tip: ${error.message}`,
        `check it with git -C ${path} status, or start the Worker under another --name`
      )
    }
    throw error
  }
  // One with commits or changes of its own may hold work, so it stays as it is.
  if ("error" in moved) {
    process.stderr.write(`dw-sdlc worker start: warning: ${path} stays on its own commit: ${moved.said}\n`)
  }
}

/** The folder `path` without the links on its way, or `path` itself while there is none. */
function realPath(path: string): string {
  try {
    return realpathSync(path)
  } catch {
    return path
  }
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
 * it, in order; what it ran. Throws `CannotRun` at the first that fails, with its output.
 */
export async function prepareWorktree(
  root: string,
  name: string,
  setup: string[],
  baseBranch: string
): Promise<Performed[]> {
  const tree = join(root, TREES, name)
  const performed: Performed[] = []
  const base = baseOf(root, baseBranch)
  const left = worktreesOf(root).find(({ path, prunable }) => path === realPath(tree) && !prunable)
  if (left === undefined) {
    performed.push(add(root, tree, name, base))
  } else {
    reuse(root, left, name, base)
  }
  const note = must(tree, ["rev-parse", "--path-format=absolute", "--git-path", SETUP_FILE])
  rmSync(note, { force: true })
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
  writeFileSync(note, `${JSON.stringify(setup)}\n`)
  return performed
}
