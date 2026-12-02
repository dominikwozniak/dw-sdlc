// What `done` hands on once the pull request is merged: the steps that finish the Landed branch. The script
// stays at reads and gh; each step is the session's or the dev's to run, so the guards see every command.

import { asked, mainCheckout } from "../git.ts"
import type { NextStep } from "../next-step.ts"
import { shellLine } from "../shell-line.ts"
import type { Checkout } from "./checkout.ts"
import type { Answer } from "./decide.ts"
import type { PrState } from "./state.ts"
import { upstreamName } from "./upstream.ts"

const SWEEP: NextStep = { by: "dev", run: "/sdlc-sweep" }

const short = (commit: string): string => commit.slice(0, 7)

/** The commit the local branch `name` is at, undefined when no such branch is local. */
function localTip(root: string, name: string): string | undefined {
  return asked(root, ["rev-parse", "--verify", "--quiet", `refs/heads/${name}^{commit}`])
}

/**
 * The local branch of the pull request's `branch`: the one checked out when it is that branch by its own
 * name or by the name its upstream gives, else the local branch of that name, else one whose upstream is it, else `branch`.
 */
function localBranch(root: string, branch: string, current: string | null): string {
  const named = (local: string): boolean => local === branch || upstreamName(root, local) === branch
  if (current !== null && named(current)) {
    return current
  }
  if (localTip(root, branch) !== undefined) {
    return branch
  }
  const locals = asked(root, ["for-each-ref", "--format=%(refname:short)", "refs/heads"])?.split("\n") ?? []
  return locals.find((local) => local !== "" && named(local)) ?? branch
}

/**
 * The steps of the main checkout: one agent step holding only what the state allows, and a line saying why
 * a branch stays. A fork's branch is its author's: nothing deletes it and nothing names it.
 */
function mainCheckoutSteps(root: string, pr: PrState, at: Checkout): NextStep[] {
  const local = localBranch(root, pr.branch, at.branch)
  const onBranch = at.branch !== null && at.branch === local
  const commands = [
    // A detached HEAD is no branch to stay on: the pull needs one.
    ...(onBranch || at.branch === null ? [shellLine(["git", "switch", pr.base])] : []),
    "git pull --rebase"
  ]
  const steps: NextStep[] = []
  const tip = pr.fromFork ? undefined : localTip(root, local)
  const stays: NextStep[] = []
  if (tip === pr.head) {
    commands.push(shellLine(["git", "branch", "-D", local]))
  } else if (tip !== undefined) {
    stays.push({
      by: "agent",
      do: `tell the dev ${local} stays: its tip ${short(tip)} is not the merged head ${short(pr.head)}`
    })
  }
  steps.push({ by: "agent", run: commands.join(" && ") }, ...stays)
  return steps
}

/**
 * `answer` with the Landed branch finished, when it is `done` and the checkout is known: the main
 * checkout's steps, or in a linked worktree the dev's `/sdlc-sweep`. Under -R it stands as it is.
 */
export function withLanded(root: string, pr: PrState, answer: Answer, at: Checkout | undefined): Answer {
  if (at === undefined || answer.action !== "done") {
    return answer
  }
  const inLinkedWorktree = mainCheckout(root) !== undefined
  if (inLinkedWorktree) {
    // The Sweep refuses in a linked worktree: the reason says where the dev runs it.
    return {
      ...answer,
      reason: `${answer.reason}; /sdlc-sweep runs from the main checkout, not this worktree`,
      next: [SWEEP]
    }
  }
  // The decision's own next at done is the dev's remote delete: it follows the main checkout's steps.
  return { ...answer, next: [...mainCheckoutSteps(root, pr, at), ...answer.next] }
}
