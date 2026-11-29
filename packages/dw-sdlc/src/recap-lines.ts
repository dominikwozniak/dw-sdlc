// The lines `dw-sdlc recap` prints beside the verdict, one fact each: the candidates, the Sweep, the pull
// requests named with --pr, the config and the Primitives.

import type { Next } from "./recap-next.ts"
import type { Rolled } from "./recap-primitives.ts"
import type { NamedPullRequest, SweepCounts } from "./recap-reads.ts"
import type { SessionConfig } from "./session-config.ts"

export function plural(howMany: number, word: string): string {
  return `${howMany} ${word}${howMany === 1 ? "" : "s"}`
}

export function candidatesLine(candidates: Next | null): string {
  if (candidates === null) {
    return "gh not asked"
  }
  if ("unread" in candidates) {
    return `not read, ${candidates.unread}`
  }
  const named = candidates.candidates.map(
    ({ number, parent }) => `#${number}${parent === null ? "" : ` (sub-issue of #${parent})`}`
  )
  return named.length === 0 ? "none" : named.join(", ")
}

export function sweepLine(sweep: SweepCounts): string {
  if (sweep === null) {
    return "none, in a linked worktree"
  }
  if ("unread" in sweep) {
    return `not read, ${sweep.unread}`
  }
  const counted = Object.entries(sweep).map(([kind, howMany]) => plural(howMany, kind))
  return counted.length === 0 ? "nothing to remove" : `would remove ${counted.join(", ")}`
}

export function pullRequestsLines(named: NamedPullRequest[]): string[] {
  return named.map((pr) => {
    if ("unread" in pr) {
      return `pull request #${pr.number}: not read, ${pr.unread}`
    }
    const merged = pr.mergedAt === null ? "" : ` at ${pr.mergedAt}`
    const failing = pr.checks.filter(({ bucket }) => bucket === "fail").length
    const pending = pr.checks.filter(({ bucket }) => bucket === "pending").length
    const checks = `${plural(pr.checks.length, "check")}, ${failing} failing, ${pending} pending`
    return `pull request #${pr.number}: ${pr.state}${merged}, ${checks}`
  })
}

export function detailsLine({ footprint, worker, gate, briefDir }: SessionConfig): string {
  const briefs = briefDir === undefined ? "" : `, briefs in ${briefDir}`
  return `details: footprint ${footprint}, worker ${worker.command} ${worker.model} ${worker.effort}, gate ${gate.command ?? "none"}${briefs}`
}

export function primitivesLine(primitives: Rolled[]): string[] {
  const named = primitives.map(({ id, class: kind }) => `${kind} ${id}`)
  return named.length === 0 ? [] : [`primitives: ${named.join(", ")}`]
}
