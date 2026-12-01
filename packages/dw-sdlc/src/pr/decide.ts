// The decision of the Ship script: one ordered list of rows, and the first row whose `when` holds for
// the pull request answers its Action at the time given; every later row that holds rides in its
// blockers. The last rows say who merges what no row before them holds back.

import type { Footprint, PrCiUnavailable, PrMerge, ResolvedConfig } from "../agentic-config.ts"
import { type NextStep, stepsEnding } from "../next-step.ts"
import { shellLine } from "../shell-line.ts"
import { BUDGET_MINUTES, type CiStanding, ciStandingOf, failure, GRACE_SECONDS, rerunSteps } from "./ci.ts"
import { devCommand } from "./host.ts"
import type { CiCheck, PrState, Thread } from "./state.ts"

export type Status = "act" | "wait" | "park" | "done"
export type Actor = "script" | "agent" | "dev"
export type Action =
  | "done"
  | "stop"
  | "wait"
  | "fix-conflicts"
  | "update-branch"
  | "fix-ci"
  | "rerun-ci"
  | "address-review"
  | "unverified"
  | "prove-locally"
  | "ci-unavailable"
  | "ci-stuck"
  | "ci-limit"
  | "awaiting-reply"
  | "awaiting-review"
  | "mark-ready"
  | "awaiting-author"
  | "awaiting-approval"
  | "partial-read"
  | "ready-to-merge"
  | "wrong-checkout"
  | "merge"
/**
 * What the decision reads beside the pull request: who merges it, where the Gate mark lives, whether a
 * Gate mark stands in for CI unavailable, whether `gate.steps` declares a Gate to leave one, and whether
 * the dev's word "merge without CI" holds for this call.
 */
export type Policy = {
  merge: PrMerge
  footprint: Footprint
  ciUnavailable: PrCiUnavailable
  gateSteps: boolean
  withoutCi: boolean
}
/** The policy a repository declares in its `pr` key and `footprint`; a flag for one call goes over it. */
export function declaredPolicy({ pr, footprint, gate }: Pick<ResolvedConfig, "pr" | "footprint" | "gate">): Policy {
  const { merge, ciUnavailable } = pr
  return { merge, footprint, ciUnavailable, gateSteps: gate.steps.length > 0, withoutCi: false }
}

/** An Action the pull request needs beside the one its answer names, so one push can fix several. */
export type Blocker = {
  action: Action
  actor: Actor
  reason: string
  details?: Record<string, unknown>
  /** The steps, in order, that answer this Action; empty when the next move is nobody's to run. */
  next: NextStep[]
}
export type Answer = Blocker & {
  status: Status
  /** Seconds to wait before calling again. */
  recheckAfter?: number
  blockers: Blocker[]
}

/** Each row reads the head's CI as one standing, computed once per decision. */
type Row = {
  when: (pr: PrState, policy: Policy, now: number, ci: CiStanding) => boolean
  answer: (pr: PrState, now: number, policy: Policy, asBlocker: boolean, ci: CiStanding) => Omit<Answer, "blockers">
  /** A row that wins answers with no blockers: a merged, closed or still-computing pull request. */
  alone?: true
  /** A row that never rides in blockers: who merges is no blocker. */
  merging?: true
  /** A row on the head's CI, which --without-ci moves aside: a Gate mark on the head stands in for CI. */
  ci?: true
}

/** Whether a Gate mark may stand in for CI unavailable: under pr.ciUnavailable ci those checks fail. */
const markStandsIn = ({ ciUnavailable }: Policy) => ciUnavailable === "gate"

/** The unresolved threads whose last comment is the viewer's, or with `false` someone else's. */
function threads(pr: PrState, lastByViewer: boolean): Thread[] {
  return pr.unresolvedThreads.filter((thread) => thread.lastByViewer === lastByViewer)
}

/**
 * Whether a change request stands that no push has answered, whatever the review decision says: GitHub
 * leaves it null where no review is required. A decision of changes requested with no review in the reply
 * to judge keeps the agent's turn too.
 */
function reviewUnanswered({ reviewDecision, changeRequests }: PrState): boolean {
  return (
    changeRequests.some(({ answered }) => !answered) ||
    (reviewDecision === "CHANGES_REQUESTED" && changeRequests.length === 0)
  )
}

/** Whether change requests stand and a push has answered every one of them: the reviewer's turn. */
function reviewAnswered(pr: PrState): boolean {
  return pr.changeRequests.length > 0 && !reviewUnanswered(pr)
}

/** The names, `a`, `a and b` or `a, b and c`. */
function namesOf(names: string[]): string {
  const last = names.at(-1)
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${last}`
}

const RESOLVE_THREAD = "mutation($id:ID!){resolveReviewThread(input:{threadId:$id}){thread{id}}}"
const REPLY_TO_THREAD =
  "mutation($id:ID!,$body:String!){addPullRequestReviewThreadReply(input:{pullRequestReviewThreadId:$id,body:$body}){comment{id}}}"

/** The gh call that runs `mutation` on a thread; `more` is appended as it stands. */
function graphql(mutation: string, id: string, more = ""): string {
  return `gh api graphql -f query=${shellLine([mutation])} -f id=${shellLine([id])}${more}`
}

function listed({ id, path, line, author, body }: Thread): Record<string, unknown> {
  return { id, path, line, author, body }
}

/** A thread the agent answers: with the command that resolves it and the one that replies, `<text>` its only blank. */
function answerable(thread: Thread): Record<string, unknown> {
  return {
    ...listed(thread),
    resolve: graphql(RESOLVE_THREAD, thread.id),
    reply: graphql(REPLY_TO_THREAD, thread.id, " -f body=<text>")
  }
}

const agent = (run: string): NextStep => ({ by: "agent", run })
const agentDo = (line: string): NextStep => ({ by: "agent", do: line })
const dev = (run: string): NextStep => ({ by: "dev", run })

/** The command that runs the Gate and leaves its mark on the head it passed on. */
export const GATE_MARK = shellLine(["dw-sdlc", "gate", "--mark"])

/** The head the agent proves with the Gate, which leaves its mark when green; red is fixed and pushed. */
function proveLocally(reason: string): Omit<Answer, "blockers"> {
  const next = [agent(GATE_MARK), agentDo("red: fix what it printed, then git push")]
  return { status: "act", action: "prove-locally", actor: "agent", reason, next }
}

/**
 * CI unavailable under pr.ciUnavailable gate: with gate.steps the agent proves the head with the Gate,
 * else the merge is the dev's, never the script's on a head nothing proved.
 */
function unavailable(pr: PrState, policy: Policy, checks: CiCheck[]): Omit<Answer, "blockers"> {
  const names = checks.map(({ name }) => `${name} ran no step`)
  const reason = `CI unavailable on ${pr.head.slice(0, 7)}: ${namesOf(names)}`
  if (policy.gateSteps) {
    return proveLocally(reason)
  }
  return {
    status: "park",
    action: "ci-unavailable",
    actor: "dev",
    reason: `${reason}: no gate.steps to prove it, so the merge is the dev's`,
    next: [dev(devCommand(pr, "merge", policy))]
  }
}

/** The merge left to the dev, `reason` saying why it is theirs. */
export function readyToMerge(pr: PrState, policy: Policy, reason: string): Omit<Answer, "blockers"> {
  const next = [dev(devCommand(pr, "merge", policy))]
  return { status: "park", action: "ready-to-merge", actor: "dev", reason, next }
}

const ROWS: Row[] = [
  {
    when: (pr) => pr.state === "MERGED",
    answer: (pr) => ({
      status: "done",
      action: "done",
      actor: "dev",
      reason: pr.mergeCommit === null ? "merged" : `merged as ${pr.mergeCommit.slice(0, 7)}`,
      next: pr.branchStands && !pr.fromFork ? [dev(shellLine(["git", "push", "origin", "--delete", pr.branch]))] : [],
      ...(pr.mergeCommit === null ? {} : { details: { mergeCommit: pr.mergeCommit } })
    }),
    alone: true
  },
  {
    when: (pr) => pr.state === "CLOSED",
    answer: () => ({
      status: "park",
      action: "stop",
      actor: "dev",
      reason: "closed without merging: reopening it is the dev's",
      next: []
    }),
    alone: true
  },
  {
    when: (pr) => pr.mergeable === "UNKNOWN",
    answer: () => ({
      status: "wait",
      action: "wait",
      actor: "script",
      reason: "mergeability-unknown",
      recheckAfter: 15,
      next: []
    }),
    alone: true
  },
  {
    when: (pr) => pr.mergeable === "CONFLICTING",
    answer: (pr) => ({
      status: "act",
      action: "fix-conflicts",
      actor: "agent",
      reason: `conflicts with ${pr.base}`,
      details: { base: pr.base },
      next: [
        agent(
          `${shellLine(["git", "fetch", "origin", pr.base])} && ${shellLine(["git", "rebase", `origin/${pr.base}`])}`
        ),
        agentDo(
          "resolve each conflict keeping both sides' intent, git rebase --continue, then git push --force-with-lease"
        )
      ]
    })
  },
  {
    // GitHub reports BEHIND only under a rule that a branch be up to date. A branch only behind its base
    // merges as it is: CI ran on its merge with the base as the base stood at that run. A red head is
    // fixed first, unless --without-ci sets CI aside: an update of it would only run CI to fail again.
    when: (pr, { withoutCi }, _, ci) =>
      pr.mergeStateStatus === "BEHIND" && (withoutCi || (ci.failing.length === 0 && ci.limit === null)),
    answer: (pr) => ({
      status: "act",
      action: "update-branch",
      actor: "script",
      reason: `behind ${pr.base}`,
      next: []
    })
  },
  {
    // Before fix-ci: the third red head in a row is the dev's. At the limit the standing holds no failing
    // check and no CI unavailable, so neither Action rides in this row's blockers.
    when: (_, __, ___, ci) => ci.limit !== null,
    answer: (pr, _, __, ___, { limit }) => {
      if (limit === null) {
        throw new Error("the ci-limit row answers only at the CI limit")
      }
      const { heads, red } = limit
      return {
        status: "park",
        action: "ci-limit",
        actor: "dev",
        reason: `CI failed on ${heads} heads in a row, the CI limit: ${namesOf(red.map(({ name }) => name))} on ${pr.head.slice(0, 7)}`,
        details: { checks: red.map(failure) },
        next: [
          { by: "dev", do: "fix the failing checks under details.checks yourself, then push" },
          { by: "dev", do: 'say "merge without CI" to merge on a Gate mark, past the failing CI' }
        ]
      }
    },
    ci: true
  },
  {
    when: (_, __, ___, ci) => ci.failing.length > 0,
    answer: (_, __, ___, asBlocker, { failing }) => ({
      status: "act",
      action: "fix-ci",
      actor: "agent",
      reason: `${failing.length} check(s) failing`,
      details: { checks: failing.map(failure) },
      next: [
        agentDo(
          `read each failing check's log under details.checks, fix the cause, ${asBlocker ? "in the same push" : "then git push"}`
        )
      ]
    }),
    ci: true
  },
  {
    when: (_, __, ___, ci) => ci.cancelled.length > 0,
    answer: (pr, _, __, ___, { cancelled }) => ({
      status: "act",
      action: "rerun-ci",
      actor: "agent",
      reason: `${cancelled.length} check(s) cancelled, with no newer push`,
      details: { checks: cancelled.map(({ name, link }) => ({ name, link })) },
      next: rerunSteps(pr.repo, cancelled)
    }),
    ci: true
  },
  {
    when: (pr) => threads(pr, false).length > 0,
    answer: (pr) => ({
      status: "act",
      action: "address-review",
      actor: "agent",
      reason: `${threads(pr, false).length} unresolved thread(s)`,
      details: { threads: threads(pr, false).map(answerable) },
      next: [
        agentDo(
          "triage each thread under details.threads against the code: fix it and run its resolve, or run its reply with why and leave it open; git push when code changed"
        )
      ]
    })
  },
  {
    when: reviewUnanswered,
    answer: (pr) => ({
      status: "act",
      action: "address-review",
      actor: "agent",
      reason: "changes requested",
      next: [
        agent(shellLine(["gh", "pr", "view", String(pr.number), "-R", pr.repo, "--json", "reviews"])),
        agentDo(
          "answer the review asking for changes with a push; with nothing to change it is the reviewer's turn: say so and stop"
        )
      ]
    })
  },
  {
    // CI unavailable under pr.ciUnavailable gate: a job GitHub never ran, as under a billing lock. A Gate
    // mark on the head stands in for it.
    when: (_, __, ___, ci) => ci.unavailable.length > 0,
    answer: (pr, _, policy, __, ci) => unavailable(pr, policy, ci.unavailable),
    ci: true
  },
  {
    // --without-ci: the dev's word waives CI, and a Gate mark on the head stands in for it, whatever CI says.
    // After the rows whose fix is a push, which would leave a new head to prove.
    when: (_, { withoutCi }, __, ci) => withoutCi && !ci.proven,
    answer: (pr) => proveLocally(`--without-ci: no Gate mark on ${pr.head.slice(0, 7)} stands in for CI`)
  },
  {
    // A head whose every check was skipped, or that has none, has run nothing; nor, within the grace,
    // one with a workflow its draft skipped whose own run since the ready has not registered. A draft runs nothing until
    // `ready` starts the run, so it is no case of it: `mark-ready` is its row.
    when: (_, __, ___, ci) => ci.unverified !== null,
    answer: (pr, _, policy, __, { unverified }) =>
      unverified === "wait"
        ? { status: "wait", action: "wait", actor: "script", reason: "unverified", recheckAfter: 15, next: [] }
        : {
            status: "park",
            action: "unverified",
            actor: "dev",
            reason:
              unverified === "none"
                ? `no check reported on ${pr.head.slice(0, 7)} within ${GRACE_SECONDS} s of reaching GitHub or its ready`
                : `every check on ${pr.head.slice(0, 7)} was skipped, ${GRACE_SECONDS} s after reaching GitHub or its ready`,
            next: [dev(devCommand(pr, "merge", policy))]
          },
    ci: true
  },
  {
    when: (_, __, ___, ci) => ci.pending !== null,
    answer: (_, now, __, ___, ci) => {
      if (ci.pending === null) {
        throw new Error("the pending row answers only on pending CI")
      }
      const { checks, start, recheckAfter } = ci.pending
      const minutes = Math.floor((now - start) / 60_000)
      return now - start <= BUDGET_MINUTES * 60_000
        ? {
            status: "wait",
            action: "wait",
            actor: "script",
            reason: "ci-pending",
            recheckAfter,
            next: []
          }
        : {
            status: "park",
            action: "ci-stuck",
            actor: "dev",
            reason: `${checks.length} check(s) pending for ${minutes} min, past the ${BUDGET_MINUTES} min budget: whether CI is stuck is the dev's to look at`,
            next: []
          }
    },
    ci: true
  },
  {
    when: (pr) => threads(pr, true).length > 0,
    answer: (pr) => ({
      status: "park",
      action: "awaiting-reply",
      actor: "dev",
      reason: `${threads(pr, true).length} thread(s) await a reply: the next reply is the reviewer's`,
      details: { threads: threads(pr, true).map(listed) },
      next: []
    })
  },
  {
    // After awaiting-reply, so CI runs first and the reviewer gets a verified fix. Only the reviewer can act: their review stands until they review again or dismiss it.
    when: reviewAnswered,
    answer: (pr) => ({
      status: "park",
      action: "awaiting-review",
      actor: "dev",
      reason: `changes requested by ${namesOf(pr.changeRequests.map(({ reviewer }) => reviewer))}, answered by a push: the next review is the reviewer's`,
      next: []
    })
  },
  {
    when: (pr) => pr.draft && pr.viewerDidAuthor,
    answer: () => ({ status: "act", action: "mark-ready", actor: "script", reason: "still a draft", next: [] })
  },
  {
    when: (pr) => pr.draft && !pr.viewerDidAuthor,
    answer: () => ({
      status: "park",
      action: "awaiting-author",
      actor: "dev",
      reason: "another author's draft: marking it ready is the author's",
      next: []
    })
  },
  {
    when: (pr) => pr.reviewDecision === "REVIEW_REQUIRED",
    answer: () => ({
      status: "park",
      action: "awaiting-approval",
      actor: "dev",
      reason: "an approving review is required: the approval is a reviewer's",
      next: []
    })
  },
  {
    // A failure or an open thread past what the read holds shows in no row above.
    when: (pr) => pr.cutOff.length > 0,
    answer: (pr) => ({
      status: "park",
      action: "partial-read",
      actor: "dev",
      reason: `the read holds only ${pr.cutOff.join(" and ")}: the merge is the dev's`,
      // No --admin: GitHub keeps enforcing its protection on what the read missed, until the dev looks.
      next: [dev(devCommand(pr, "merge", { withoutCi: false }))]
    })
  },
  {
    when: (pr) => !pr.viewerDidAuthor,
    answer: (pr, _, policy) => readyToMerge(pr, policy, "another author's pull request: the merge is the dev's"),
    merging: true
  },
  {
    when: (_, { merge }) => merge === "auto",
    answer: () => ({
      status: "act",
      action: "merge",
      actor: "script",
      reason: "green, no open thread or change request, and the viewer's own",
      next: []
    }),
    merging: true
  },
  {
    when: (_, { merge }) => merge === "ask",
    answer: (pr, _, policy) => readyToMerge(pr, policy, "pr.merge is ask: the merge is the dev's"),
    merging: true
  }
]

/** `<status> <action>`, the action dropped when it repeats the status. */
export function labelOf({ status, action }: Pick<Answer, "status" | "action">): string {
  return status === action ? status : `${status} ${action}`
}

/** The label and the reason, then the recheck and each step of `next` in order, marked agent or dev. */
export function lineOf(answer: Answer): string {
  const { reason, next, recheckAfter } = answer
  const recheck = recheckAfter === undefined ? "" : `, recheck in ${recheckAfter} s`
  return `${labelOf(answer)}: ${reason}${recheck}${stepsEnding(next)}`
}

function blockerOf({ action, actor, reason, details, next }: Omit<Answer, "blockers">): Blocker {
  return { action, actor, reason, ...(details === undefined ? {} : { details }), next }
}

/** The Action `pr` needs at `now`, milliseconds since the epoch, under `policy`. */
export function decide(pr: PrState, now: number, policy: Policy): Answer {
  const rows = policy.withoutCi ? ROWS.filter((row) => row.ci !== true) : ROWS
  const ci = ciStandingOf(pr, markStandsIn(policy), now)
  const index = rows.findIndex((row) => row.when(pr, policy, now, ci))
  const row = rows[index]
  if (row === undefined) {
    throw new Error(`no row of the decision matches ${pr.url} under pr.merge ${policy.merge}`)
  }
  const later =
    row.alone === true ? [] : rows.slice(index + 1).filter((other) => !other.merging && other.when(pr, policy, now, ci))
  return {
    ...row.answer(pr, now, policy, false, ci),
    blockers: later.map((other) => blockerOf(other.answer(pr, now, policy, true, ci)))
  }
}
