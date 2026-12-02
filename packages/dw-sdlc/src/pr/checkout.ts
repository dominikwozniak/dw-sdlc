// The local checkout against the pull request: whether it is the pull request's branch, and where its
// tip stands against the head GitHub holds. The Ship script reads it before it hands the agent a fix.

import { asked, findRepository } from "../git.ts"
import type { NextStep } from "../next-step.ts"
import { shellLine } from "../shell-line.ts"
import type { Answer } from "./decide.ts"
import type { PrState } from "./state.ts"
import { upstreamName } from "./upstream.ts"

/** The branch checked out, null on a detached HEAD, and the commit it stands at. */
export type Checkout = { branch: string | null; head: string }

/**
 * What the checkout is to the pull request: its branch at the head, behind it, with commits on top of it, or
 * diverged from it, or another branch.
 */
type Standing = "current" | "behind" | "ahead" | "diverged" | "elsewhere"

/** The checkout at `root`; undefined outside a repository or on a branch with no commit. */
export function readCheckout(root: string): Checkout | undefined {
  if (findRepository(root) === undefined) {
    return undefined
  }
  const head = asked(root, ["rev-parse", "--verify", "--quiet", "HEAD"])
  if (head === undefined) {
    return undefined
  }
  return { branch: asked(root, ["symbolic-ref", "--quiet", "--short", "HEAD"]) ?? null, head }
}

/**
 * Where the checkout stands, on the pull request's branch by its name or its upstream's. Behind: its tip is
 * before the head, or the head is not fetched, which the pull fetches. Ahead: the head is before its tip.
 * Any other tip has diverged, as after a force push on either side.
 */
function standingOf(root: string, pr: Pick<PrState, "branch" | "head" | "commits">, at: Checkout): Standing {
  const { branch, head } = at
  const onBranch = branch !== null && (branch === pr.branch || upstreamName(root, branch) === pr.branch)
  if (!onBranch) {
    return "elsewhere"
  }
  if (head === pr.head) {
    return "current"
  }
  const fetched = asked(root, ["cat-file", "-e", `${pr.head}^{commit}`]) !== undefined
  if (pr.commits.includes(head) || !fetched || isAncestor(root, head, pr.head)) {
    return "behind"
  }
  return isAncestor(root, pr.head, head) ? "ahead" : "diverged"
}

const isAncestor = (root: string, commit: string, of: string): boolean =>
  asked(root, ["merge-base", "--is-ancestor", commit, of]) !== undefined

const short = (commit: string): string => commit.slice(0, 7)

/**
 * The answer that leaves the checkout to the dev: on another branch the dev switches to the pull request's;
 * on its branch diverged from the head, the dev picks the side that wins.
 */
function wrongCheckout(
  root: string,
  pr: PrState,
  { branch, head }: Checkout,
  standing: "diverged" | "elsewhere"
): Answer {
  const where = branch === null ? "a detached HEAD" : branch
  const diverged = standing === "diverged"
  return {
    status: "park",
    action: "wrong-checkout",
    actor: "dev",
    reason: diverged
      ? `the checkout on ${where} at ${short(head)} has diverged from ${short(pr.head)}, the head of the pull request`
      : `the checkout is on ${where}, not on ${pr.branch} at ${short(pr.head)}, the branch of the pull request`,
    details: { branch, head, expected: { branch: pr.branch, head: pr.head } },
    next: [
      diverged
        ? {
            by: "dev",
            do: `pick the side that wins: git pull --rebase keeps both, ${pushOf(root, branch, pr, ["--force-with-lease"])} the checkout's`
          }
        : { by: "dev", run: `git switch ${pr.branch}` }
    ],
    blockers: []
  }
}

const PULL: NextStep = { by: "agent", run: "git pull --rebase" }

/** The push of `branch` to the pull request's: by name where its upstream gives another, as a bare push refuses. */
function pushOf(root: string, branch: string | null, pr: PrState, flags: string[] = []): string {
  const remote =
    branch === null || branch === pr.branch ? undefined : asked(root, ["config", "--get", `branch.${branch}.remote`])
  return shellLine(["git", "push", ...flags, ...(remote === undefined ? [] : [remote, `HEAD:${pr.branch}`])])
}

/**
 * `answer` with the checkout taken into account, when it hands the agent a fix: on the pull request's
 * branch behind the head `git pull --rebase` comes first in `next`; anywhere else the dev switches first.
 * An answer with no step for the agent stands as the pull request alone gives it.
 */
export function withCheckout(root: string, pr: PrState, answer: Answer, at: Checkout | undefined): Answer {
  if (at === undefined || answer.status !== "act" || answer.actor !== "agent") {
    return answer
  }
  const standing = standingOf(root, pr, at)
  if (standing === "current") {
    return answer
  }
  if (standing === "behind" || standing === "ahead") {
    const first: NextStep = standing === "behind" ? PULL : { by: "agent", run: pushOf(root, at.branch, pr) }
    return { ...answer, next: [first, ...answer.next] }
  }
  return wrongCheckout(root, pr, at, standing)
}
