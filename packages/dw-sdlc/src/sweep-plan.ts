// The Sweep's plan: fetches origin, then sorts each linked worktree, local branch, Worker's terminal,
// DerivedData folder and Worker's simulator into what a Sweep removes and what it keeps. It removes nothing, so `dw-sdlc recap` reads it too.

import { existsSync } from "node:fs"

import { resolveConfig } from "./agentic-config.ts"
import { CannotRun } from "./cannot-run.ts"
import { SLOW_LIMIT_MS } from "./exec.ts"
import { asked, git } from "./git.ts"
import { type Landing, landedOn, landingOf } from "./landed.ts"
import { shellLine } from "./shell-line.ts"
import { derivedDataPlan, derivedDataRoot } from "./sweep-derived-data.ts"
import type { Judged, Kept, Planned } from "./sweep-removal.ts"
import { type Simulator, simulatorPlan } from "./sweep-simulators.ts"
import {
  type Holder,
  holdersOf,
  keptIn,
  lockHolder,
  outsideWorktrees,
  stopsOf,
  type Terminals,
  whyHeld
} from "./sweep-terminals.ts"
import {
  branchesOf,
  forcedDelete,
  heldBranch,
  switchOff,
  tipOf,
  type Tree,
  unlockCommand,
  whyUnclean,
  worktreesOf
} from "./sweep-trees.ts"
import { type LockVerdict, lockVerdict } from "./worktree-lock.ts"

function fetchOrigin(root: string): void {
  if (asked(root, ["remote", "get-url", "origin"]) === undefined) {
    return
  }
  const fetched = git(root, ["fetch", "--quiet", "origin"], { limitMs: SLOW_LIMIT_MS })
  if ("error" in fetched) {
    throw new CannotRun(`git fetch origin failed: ${fetched.said}`, "check the network, then call again")
  }
}

/** The branch refs/remotes/origin/HEAD names, if it names one of origin. */
function originHead(root: string): string | undefined {
  const prefix = "refs/remotes/origin/"
  const ref = asked(root, ["symbolic-ref", "-q", "refs/remotes/origin/HEAD"])
  return ref !== undefined && ref.startsWith(prefix) && ref.length > prefix.length
    ? ref.slice(prefix.length)
    : undefined
}

/** The base branch the guard reads: `baseBranch` of the config, under `auto` the branch origin/HEAD names. */
function baseOf(root: string, head: string | undefined): { name: string; ref: string } {
  const configured = resolveConfig(root).config.baseBranch
  const name = configured === "" || configured === "auto" ? head : configured
  if (name === undefined) {
    throw new CannotRun(
      "no base branch is known to check the branches against: origin/HEAD names no branch of origin",
      "run git remote set-head origin --auto, or set baseBranch in .ai/agentic.config.json"
    )
  }
  const ref = `refs/remotes/origin/${name}`
  if (
    asked(root, ["check-ref-format", ref]) === undefined ||
    asked(root, ["rev-parse", "--verify", "-q", `${ref}^{commit}`]) === undefined
  ) {
    throw new CannotRun(
      `the base branch origin/${name} is not here to check the branches against`,
      "run git fetch origin, or fix baseBranch in .ai/agentic.config.json"
    )
  }
  return { name, ref }
}

/** Why the worktree stays, with the dev's command when there is one, or null when its whole set passes. */
function whyTreeStays(
  baseRef: string,
  landing: (tip: string) => Landing | undefined,
  tree: Tree,
  lock: LockVerdict,
  holders: Holder[]
): Pick<Kept, "reason" | "command"> | null {
  const { path } = tree
  if (lock.state === "stays") {
    return lock
  }
  const held = whyHeld(holders)
  if (held !== null) {
    return held
  }
  if (tree.prunable || !existsSync(path)) {
    const prune = shellLine(["git", "worktree", "prune"])
    return {
      reason: "its folder is gone",
      command: lock.state === "stale" ? `${unlockCommand(path)} && ${prune}` : prune
    }
  }
  const unclean = whyUnclean(path, lock.state === "stale")
  if (unclean !== null) {
    return unclean
  }
  if (landing(tree.head) === undefined) {
    const at = tree.branch === undefined ? `its detached HEAD ${tree.head.slice(0, 9)}` : `its HEAD on ${tree.branch}`
    return { reason: `${at} is on no commit of ${baseRef.replace("refs/remotes/", "")} since it forked`, command: null }
  }
  return null
}

/** What keeps a branch whatever its work: the default branch, the base, a protected branch, a worktree's. */
type Footing = {
  head: string | undefined
  baseBranch: string
  protectedBranches: string[]
  /** Each branch a worktree holds: the main checkout's, or one a kept worktree has, with why. */
  held: Map<string, { path: string; reason: string }>
}

/** A branch kept for what it is, never the dev's to decide. */
function standing(reason: string): Omit<Kept, "kind" | "name"> {
  return { reason, command: null, dev: false }
}

/** Why `branch` stays whatever its work, or null when only its work decides. */
function stays(
  branch: string,
  { head, baseBranch, protectedBranches, held }: Footing
): Omit<Kept, "kind" | "name"> | null {
  if (branch === head) {
    return standing("the default branch")
  }
  if (branch === baseBranch) {
    return standing("the base branch")
  }
  if (protectedBranches.includes(branch)) {
    return standing("a protected branch")
  }
  const hold = held.get(branch)
  return hold === undefined ? null : { reason: hold.reason, command: null, dev: true }
}

/**
 * Fetches origin, then sorts each linked worktree, local branch, Worker's terminal, DerivedData folder
 * under `derivedData` and listed simulator of `simulators` into what goes and what stays.
 */
export function judge(
  root: string,
  terminals: Terminals | undefined,
  derivedData: string | undefined = derivedDataRoot(),
  simulators?: Simulator[]
): Judged {
  fetchOrigin(root)
  const head = originHead(root)
  const base = baseOf(root, head)
  const baseName = `origin/${base.name}`
  // A worktree's HEAD and its branch's tip are often one commit: GitHub is asked once for it.
  const landings = new Map<string, Landing | undefined>()
  const landing = (tip: string): Landing | undefined => {
    if (!landings.has(tip)) {
      landings.set(tip, landingOf(root, base.ref, tip))
    }
    return landings.get(tip)
  }
  const [checkout, ...linked] = worktreesOf(root)
  if (checkout === undefined) {
    throw new CannotRun("git lists no worktree", "check the repository with git worktree list")
  }
  const holders =
    terminals === undefined
      ? new Map<string, Holder[]>()
      : holdersOf(
          terminals,
          checkout.path,
          linked.map(({ path }) => path)
        )
  const verdicts = linked.map((tree) => {
    const lock = lockVerdict(tree.path, tree.lock)
    const here = holders.get(tree.path) ?? []
    const pid = lock.state === "stays" ? lock.pid : undefined
    const workerLock = pid !== undefined && lockHolder(pid, here) !== undefined ? { pid } : undefined
    const why = whyTreeStays(base.ref, landing, tree, workerLock === undefined ? lock : { state: "none" }, here)
    return { tree, lock, here, why, workerLock }
  })
  const staying = verdicts.filter(({ why }) => why !== null).map(({ tree }) => tree)
  const held: Footing["held"] = new Map()
  for (const tree of [checkout, ...staying]) {
    const hold = heldBranch(tree)
    if (hold !== undefined) {
      held.set(hold.branch, { path: tree.path, reason: hold.reason })
    }
  }
  const footing: Footing = {
    head,
    baseBranch: base.name,
    protectedBranches: resolveConfig(root).config.guardrails.protectedBranches,
    held
  }
  const removed: Planned[] = []
  const kept: Kept[] = []
  const judged = new Set<string>()
  const judgeBranch = (name: string): void => {
    if (judged.has(name)) {
      return
    }
    judged.add(name)
    const why = stays(name, footing)
    const off = why?.dev === true && held.get(name)?.path === checkout.path ? switchOff(root, base, name) : null
    if (why !== null) {
      kept.push({ kind: "branch", name, ...why, ...off })
      return
    }
    // The tip read once, so the branch goes only while it still points at the commit judged Landed.
    const tip = tipOf(root, name)
    const landed = tip === undefined ? undefined : landing(tip)
    if (tip !== undefined && landed !== undefined) {
      removed.push({ kind: "branch", name, reason: landedOn(baseName, landed), at: tip })
    } else {
      const reason = `its work is on no commit of ${baseName} since it forked`
      kept.push({ kind: "branch", name, reason, command: forcedDelete(name), dev: true })
    }
  }
  const outside =
    terminals === undefined
      ? { remove: [], keep: [] }
      : outsideWorktrees(terminals, [checkout.path, ...linked.map(({ path }) => path)])
  removed.push(...outside.remove)
  for (const { name, reason } of outside.keep) {
    kept.push({ kind: "terminal", name, reason, command: null, dev: true })
  }
  const going = verdicts.filter(({ why }) => why === null).map(({ tree }) => tree.path)
  const builds = derivedDataPlan(
    derivedData,
    checkout.path,
    going,
    linked.map(({ path }) => path)
  )
  const devices = simulatorPlan(simulators, going)
  for (const { tree, lock, here, why, workerLock } of verdicts) {
    if (why !== null) {
      kept.push({ kind: "worktree", name: tree.path, ...why, dev: true })
      kept.push(...keptIn(here, tree.path).map((item) => ({ kind: "terminal" as const, ...item, dev: true })))
      continue
    }
    removed.push(...stopsOf(here, tree.path))
    const reason = `clean, its HEAD is ${landedOn(baseName, landing(tree.head) ?? {})}`
    removed.push({
      kind: "worktree",
      name: tree.path,
      reason,
      at: tree.head,
      ...(tree.branch === undefined ? {} : { holds: tree.branch }),
      ...(lock.state === "stale" ? { stale: lock } : {}),
      ...(workerLock === undefined ? {} : { workerLock })
    })
    removed.push(...(builds.byTree.get(tree.path) ?? []), ...(devices.get(tree.path) ?? []))
    if (tree.branch !== undefined) {
      judgeBranch(tree.branch)
    }
  }
  branchesOf(root).forEach(judgeBranch)
  removed.push(...builds.orphans)
  return { base: baseName, removed, kept }
}
