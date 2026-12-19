// What `dw-sdlc recap` reads beside its own checkout: the Sweep's plan, counted, and the pull requests the
// session touched, by number. Neither stops a Recap: what a read could not answer says why.

import { mainCheckout } from "./agentic-config.ts"
import { CannotRun } from "./cannot-run.ts"
import type { Reads } from "./pr/read.ts"
import type { Bucket } from "./pr/state.ts"
import { judge } from "./sweep-plan.ts"
import { readTerminals, sweepingTerminal } from "./sweep-terminals.ts"

/** The kinds a Sweep removes, counted: a lifted lock and a simulator go with their worktree and DerivedData is Xcode's cache, so none counts. */
export type SweepKind = "branch" | "worktree" | "terminal"
/** What a Sweep would remove, by kind, a kind with none left out; null in a linked worktree, where it refuses. */
export type SweepCounts = Partial<Record<SweepKind, number>> | { unread: string } | null

/** The Sweep's plan of the main checkout at `root`, read and never carried out. */
export function sweepCounts(root: string): SweepCounts {
  if (mainCheckout(root) !== undefined) {
    return null
  }
  try {
    const own = sweepingTerminal()
    const { removed } = judge(root, own === undefined ? undefined : readTerminals(own))
    const counts: Partial<Record<SweepKind, number>> = {}
    for (const { kind } of removed) {
      if (kind !== "lock" && kind !== "derived-data" && kind !== "simulator") {
        counts[kind] = (counts[kind] ?? 0) + 1
      }
    }
    return counts
  } catch (error) {
    if (error instanceof CannotRun) {
      return { unread: error.message }
    }
    throw error
  }
}

/** Whether a Sweep would remove something: counts that hold at least one item. */
export function wouldRemove(sweep: SweepCounts): boolean {
  return sweep !== null && !("unread" in sweep) && Object.keys(sweep).length > 0
}

/** One pull request named with `--pr`: its state, when it merged and its checks, or why it could not be read. */
export type NamedPullRequest =
  | {
      number: number
      url: string
      state: "OPEN" | "CLOSED" | "MERGED"
      mergedAt: string | null
      checks: { name: string; bucket: Bucket; required: boolean; link: string | null }[]
    }
  | { number: number; unread: string }

/** Each pull request of `numbers`, once, in the order given. */
export function namedPullRequests(reads: Reads, numbers: number[]): NamedPullRequest[] {
  return [...new Set(numbers)].map((number) => {
    try {
      const { url, state, mergedAt, checks } = reads.named({ number, repo: undefined }, "recap")
      return {
        number,
        url,
        state,
        mergedAt,
        checks: checks.map(({ name, bucket, required, link }) => ({ name, bucket, required, link }))
      }
    } catch (error) {
      if (error instanceof CannotRun) {
        return { number, unread: error.message }
      }
      throw error
    }
  })
}
