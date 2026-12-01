// `dw-sdlc recap`: the facts a Recap rests on and whether the session can be closed, read from git and
// gh. It writes nothing: the Action of the branch's pull request is the Ship script's decision, read.

import { findRepository, mainCheckout, resolveConfig } from "../agentic-config.ts"
import { CannotRun, readArgs, usageError } from "../cannot-run.ts"
import { asked, must } from "../git.ts"
import { type NextStep, stepsEnding } from "../next-step.ts"
import { pausedIn } from "../paused-operation.ts"
import { type Answer, declaredPolicy, labelOf, lineOf } from "../pr/decide.ts"
import { gateMarks } from "../pr/gate-marks.ts"
import { defaultBranch, ghReads, namedProblem, now, type Reads } from "../pr/read.ts"
import { readCheckout, shipAnswer } from "../pr/ship-answer.ts"
import type { PrState } from "../pr/state.ts"
import { holds } from "../pr/upstream.ts"
import { candidatesLine, detailsLine, plural, primitivesLine, pullRequestsLines, sweepLine } from "../recap-lines.ts"
import { type Candidate, type Next, READY_LABEL, readNext } from "../recap-next.ts"
import { type Rolled, rollup } from "../recap-primitives.ts"
import { type NamedPullRequest, namedPullRequests, type SweepCounts, sweepCounts, wouldRemove } from "../recap-reads.ts"
import { type SessionConfig, sessionConfig } from "../session-config.ts"
import { isLive, type Worker, workersOf, workingFolders } from "../worker/herdr.ts"

export const summary = "the facts a Recap rests on, whether the session can be closed and what could come next"

const USAGE = `Usage: dw-sdlc recap [--pr <n>]... [--json]

Reads the current branch, its uncommitted changes, the commits that reach no remote, its pull request
and whether the session sits in a linked worktree, and answers whether the session can be closed, with
every reason. It writes nothing: the pull request's Action is the one dw-sdlc pr ship would answer, read
and never performed.

The session cannot be closed over any of these:
  a paused rebase, merge, cherry-pick, revert or bisect;
  an uncommitted change;
  a commit pushed nowhere or only part of the way;
  an open pull request, whatever its Action;
  commits on top of the base that no pull request holds. The default branch and a branch
  guardrails.protectedBranches names need no pull request;
  a live Worker this session started as a Lead, in a terminal herdr started ($HC_TERMINAL_ID): its
  report has no one to reach once the Lead is gone. A Worker whose turn ended is still live.

A pull request closed without merging merges nothing, and a detached HEAD names no pull request. There a
commit counts as pushed only on a remote branch, and the command asks the remote which branches still
stand. A branch force-pushed since the last fetch can still read as holding it, so fetch first to be exact.

Beside the facts it lists the Primitives the session's branch changed, as primitives --diff classes them
from its merge-base with origin/<default>: ids and classes, none on the default branch or in a repository
with no catalogue. A catalogue it cannot read lists none, with a warning.

A linked worktree is a reason beside the verdict, never against it: the session cannot remove the
directory it runs in.

Beside the verdict it lists the candidates for the next session, as candidates: the open issues labelled
${READY_LABEL} with no assignee and no open blocker, of the 100 opened first. The open sub-issues of an
issue the branch's pull request closes come first, then the rest, each in issue order; an issue it closes
is no candidate. Choosing one is the Recap's, never the command's. A backlog it cannot read lists none,
with a warning, and leaves the verdict as it is.

--pr <n> names a pull request the session touched, once for each: its state, when it merged and its
checks, as pullRequests, beside the branch's own pullRequest. One it cannot read says why and stops
nothing.

In the main checkout it reads what a Sweep would remove, as sweep: the counts by kind (branch, worktree,
terminal), a lock counted with its worktree and a kind with none left out. It fetches origin, as the Sweep
does, and removes nothing. In a linked worktree sweep is null, since the Sweep refuses there; one it cannot
read is { unread: <reason> }.

details holds what a Brief rests on: footprint, worker.command, worker.model, worker.effort and gate.command,
with briefDir, <git common dir>/dw-sdlc/briefs, under footprint local. A repository with no config gets
claude, sonnet, high and github.

next holds the steps that are the dev's, the facts naming them: /sdlc-sweep when sweep would remove
something, and the command a reason of the verdict names, such as git push.

One line a fact, ending in the steps, or one document with --json:
  { ...the facts, pullRequest, pullRequests, workers, primitives, close, candidates, sweep, details, next }.
Needs an authenticated gh and a remote it can read, and in herdr hc on PATH. A detached HEAD or a
repository with no remote asks gh nothing for the branch, and the pull request fact says so; outside
herdr the workers fact says so.

Exit 0 the session can be closed, 1 it cannot, 2 when it cannot run.
Under --json exit 2 prints { error, remedy, performed } on stdout; performed is empty, as the call ran nothing.`

type ReasonId =
  | "paused"
  | "uncommitted"
  | "unpushed"
  | "no-upstream"
  | "no-pull-request"
  | "open-pull-request"
  | "orphaned"
  | "workers"
  | "merged"
  | "closed"
  | "worktree"
  | "clean"

/** Why the verdict is what it is: `blocks` says the reason keeps the session open, `run` the dev's command that answers it. */
type Reason = { id: ReasonId; blocks: boolean; text: string; run?: string }

type Local = {
  /** Null on a detached HEAD. */
  branch: string | null
  /** Null before the first commit. */
  head: string | null
  uncommitted: number
  /** Null when none is set, it is a local branch or its ref is gone from the remote. */
  upstream: string | null
  /** The commits past the upstream or, without one, on no remote; none when an open or merged pull request holds the head. */
  unpushed: number
  /** The operation git has paused, whose tree can read clean at a pushed commit; null when none is. */
  paused: string | null
  /** The checkout's top level, and whether it is a linked worktree. */
  worktree: { linked: boolean; path: string }
}

/** The Ship script's answer on the branch's pull request, beside what identifies it. */
type Shipped = { pr: PrState; answer: Answer }

function count(root: string, args: string[]): number {
  return Number(must(root, ["rev-list", "--count", ...args]))
}

function remotesOf(root: string): string[] {
  return must(root, ["remote"])
    .split("\n")
    .filter((remote) => remote !== "")
}

/** The remote-tracking upstream of `branch`, as `--remotes` names it, unless git reports its ref gone. */
function upstreamOf(root: string, branch: string): string | null {
  const prefix = "refs/remotes/"
  const format = "%(upstream) %(upstream:track)"
  const [ref = "", track] = must(root, ["for-each-ref", `--format=${format}`, `refs/heads/${branch}`]).split(" ")
  return ref.startsWith(prefix) && track !== "[gone]" ? ref.slice(prefix.length) : null
}

function readLocal(root: string): Local {
  const branch = asked(root, ["symbolic-ref", "--quiet", "--short", "HEAD"]) ?? null
  const head = asked(root, ["rev-parse", "--verify", "--quiet", "HEAD"]) ?? null
  // Without the flag, git status refreshes the index, a write under a session working in this checkout.
  const status = must(root, ["--no-optional-locks", "status", "--porcelain", "--untracked-files=normal"])
  const upstream = branch === null ? null : upstreamOf(root, branch)
  const pushed = upstream === null ? ["HEAD", "--not", "--remotes"] : ["@{upstream}..HEAD"]
  return {
    branch,
    head,
    uncommitted: status === "" ? 0 : status.split("\n").length,
    upstream,
    unpushed: head === null ? 0 : count(root, pushed),
    paused: pausedIn(must(root, ["rev-parse", "--absolute-git-dir"])) ?? null,
    worktree: { linked: mainCheckout(root) !== undefined, path: root }
  }
}

/** The live Workers this session started as a Lead, each in the folder it works in; null outside herdr. */
function liveWorkers(): Worker[] | null {
  const lead = process.env.HC_TERMINAL_ID
  if (lead === undefined || lead === "") {
    return null
  }
  try {
    return workingFolders(workersOf(lead, false).filter(isLive))
  } catch (error) {
    throw error instanceof CannotRun ? error.orRemedy("check hc ls, then call again") : error
  }
}

function workersText(workers: Worker[]): string {
  return workers.map((worker) => `${worker.name} (${worker.status})`).join(", ")
}

/** This checkout's pull request and the Action the Ship script's decision gives it, or null when it has none. */
function readShipped(root: string, reads: Reads): Shipped | null {
  // An invalid config layer resolves to ask, as in the Ship script.
  const policy = declaredPolicy(resolveConfig(root).config)
  const found = reads.checkout(root)
  return "problem" in found ? null : { pr: found, answer: shipAnswer(root, found, now(), policy, readCheckout(root)) }
}

/**
 * The tracking refs, as `--remotes` names them, that the remote contradicts, which only a fetch would show:
 * a branch it no longer has, its `HEAD`, and the session's own branch where it moved. A remote out of reach
 * holds nothing; any other moved branch counts as before (plugins/sdlc-sessions/README.md says why).
 */
function staleTracking(root: string, { branch, upstream }: Local): string[] {
  return remotesOf(root).flatMap((remote) => {
    const live = new Map(
      (asked(root, ["ls-remote", "--heads", remote]) ?? "").split("\n").map((line): [string, string] => {
        const [oid = "", ref = ""] = line.split("\t")
        return [ref.replace("refs/heads/", `${remote}/`), oid]
      })
    )
    return must(root, ["for-each-ref", "--format=%(refname:lstrip=2) %(objectname)", `refs/remotes/${remote}`])
      .split("\n")
      .map((line) => line.split(" "))
      .filter(([tracking = "", oid]) => {
        const own = tracking === upstream || tracking === `${remote}/${branch}`
        return tracking !== "" && (!live.has(tracking) || (own && live.get(tracking) !== oid))
      })
      .map(([tracking = ""]) => tracking)
  })
}

/**
 * Where the head stands once the pull request is read. A commit an open or merged one holds is on GitHub,
 * whatever became of the upstream. A closed one merges nothing and a detached HEAD names none, so there only
 * a remote branch that still stands counts for the head. A paused operation has answered already.
 */
function standing(root: string, read: Local, shipped: Shipped | null, held: boolean): Local {
  const asksRemote = read.paused === null && (read.branch === null || shipped?.pr.state === "CLOSED")
  if (!asksRemote || read.head === null) {
    return held ? { ...read, unpushed: 0 } : read
  }
  const stale = staleTracking(root, read)
  if (read.upstream !== null && !stale.includes(read.upstream)) {
    return read
  }
  const unpushed = count(root, ["HEAD", ...notOnRemotes(stale)])
  return { ...read, upstream: null, unpushed }
}

/** `rev-list` arguments that leave out what a remote branch holds, by the tracking refs still true. */
function notOnRemotes(stale: string[]): string[] {
  return ["--not", ...stale.map((tracking) => `--exclude=${tracking}`), "--remotes"]
}

/**
 * The commits of a closed pull request that left the branch, as by a reset, and that no remote branch holds.
 * A head this checkout never had was never this session's to lose.
 */
function orphanedOf(root: string, read: Local, shipped: Shipped | null, held: boolean): number {
  if (shipped?.pr.state !== "CLOSED" || held || read.paused !== null) {
    return 0
  }
  return Number(asked(root, ["rev-list", "--count", shipped.pr.head, ...notOnRemotes(staleTracking(root, read))]) ?? 0)
}

/** How many commits sit on top of `base`, the branch a pull request for them would merge into. */
type Ahead = { base: string; commits: number }

/**
 * The commits on top of the base that no pull request holds, a merged one's `held` commits left out. A branch
 * the config protects, and the default branch, take changes through pull requests: neither needs one.
 */
function aheadOf(root: string, branch: string, baseOf: () => string, held: string[]): Ahead | null {
  if (resolveConfig(root).config.guardrails.protectedBranches.includes(branch)) {
    return null
  }
  const base = baseOf()
  if (branch === base) {
    return null
  }
  const refs = remotesOf(root)
    .map((remote) => `refs/remotes/${remote}/${base}`)
    .filter((ref) => asked(root, ["rev-parse", "--verify", "--quiet", ref]) !== undefined)
  const ahead = must(root, ["rev-list", "HEAD", "--not", ...refs]).split("\n")
  return { base, commits: ahead.filter((commit) => commit !== "" && !held.includes(commit)).length }
}

function unpushedReason({ branch, upstream, unpushed }: Local, remote: string | null): Reason {
  const commits = plural(unpushed, "commit")
  if (upstream !== null) {
    return { id: "unpushed", blocks: true, text: `${commits} not pushed to ${upstream}`, run: "git push" }
  }
  const where = branch === null ? "on a detached HEAD, on no remote" : "on a branch with no upstream"
  const reason: Reason = { id: "no-upstream", blocks: true, text: `${commits} ${where}` }
  return branch === null || remote === null ? reason : { ...reason, run: `git push -u ${remote} ${branch}` }
}

function pullRequestReason({ pr, answer }: Shipped): Reason {
  const name = `pull request #${pr.number}`
  if (pr.state === "OPEN") {
    return { id: "open-pull-request", blocks: true, text: `${name} is open: ${labelOf(answer)}: ${answer.reason}` }
  }
  return { id: pr.state === "MERGED" ? "merged" : "closed", blocks: false, text: `${name} ${answer.reason}` }
}

/** The reason when none blocks; `askedGh` false says what the verdict never read, so it claims no more. */
function cleanReason(askedGh: boolean): Reason {
  const text = askedGh
    ? "nothing is uncommitted, unpushed or open"
    : "nothing is uncommitted or unpushed; gh was not asked"
  return { id: "clean", blocks: false, text }
}

/** What the close verdict reads beside the checkout. */
type Facts = {
  shipped: Shipped | null
  ahead: Ahead | null
  orphaned: number
  askedGh: boolean
  workers: Worker[] | null
  /** The candidates for the next session, or why they are unread; null where gh was not asked. */
  candidates: Next | null
  /** Where a push of a branch with no upstream goes: `origin`, else the first remote; null for none. */
  remote: string | null
}

function reasonsOf(local: Local, { shipped, ahead, orphaned, askedGh, workers, remote }: Facts): Reason[] {
  const all: Reason[] = []
  if (local.paused !== null) {
    all.push({ id: "paused", blocks: true, text: `a ${local.paused} is paused` })
  }
  if (local.uncommitted > 0) {
    all.push({ id: "uncommitted", blocks: true, text: plural(local.uncommitted, "uncommitted change") })
  }
  if (local.unpushed > 0) {
    all.push(unpushedReason(local, remote))
  }
  if (ahead !== null && ahead.commits > 0) {
    const text = `${plural(ahead.commits, "commit")} on top of ${ahead.base} in no pull request`
    all.push({ id: "no-pull-request", blocks: true, text })
  }
  if (shipped !== null && orphaned > 0) {
    const text = `${plural(orphaned, "commit")} of pull request #${shipped.pr.number} on no remote branch`
    all.push({ id: "orphaned", blocks: true, text })
  }
  if (shipped !== null) {
    all.push(pullRequestReason(shipped))
  }
  if (workers !== null && workers.length > 0) {
    const text = `${plural(workers.length, "live Worker")}: ${workersText(workers)}`
    all.push({ id: "workers", blocks: true, text })
  }
  if (!all.some((reason) => reason.blocks)) {
    all.unshift(cleanReason(askedGh))
  }
  if (local.worktree.linked) {
    all.push({ id: "worktree", blocks: false, text: `the worktree at ${local.worktree.path} is left to remove` })
  }
  return all
}

/** The verdict and the line a Recap quotes: after "no" only what blocks, after "yes" every reason. */
function closeOf(reasons: Reason[]): { verdict: "yes" | "no"; line: string; reasons: Reason[] } {
  const blocking = reasons.filter((reason) => reason.blocks)
  const verdict = blocking.length > 0 ? "no" : "yes"
  const shown = blocking.length > 0 ? blocking : reasons
  const line = `Close the session: ${verdict}, because ${shown.map((reason) => reason.text).join("; ")}`
  return { verdict, line, reasons }
}

function workersLine(workers: Worker[] | null): string {
  if (workers === null) {
    return "not in herdr"
  }
  return workers.length === 0 ? "none live" : `${workers.length} live: ${workersText(workers)}`
}

/** What the dev does next, each step one the facts name: a command a reason of the verdict names, then the Sweep. */
function stepsOf(reasons: Reason[], sweep: SweepCounts): NextStep[] {
  const named: NextStep[] = reasons.flatMap((reason) =>
    reason.run === undefined ? [] : [{ by: "dev", run: reason.run }]
  )
  return wouldRemove(sweep) ? [...named, { by: "dev", run: "/sdlc-sweep" }] : named
}

/** What a Recap reads beside the checkout's own facts. */
type Beside = {
  sweep: SweepCounts
  pullRequests: NamedPullRequest[]
  details: SessionConfig
  next: NextStep[]
}

function linesOf(
  local: Local,
  { shipped, askedGh, workers, candidates }: Facts,
  { sweep, pullRequests, details, next }: Beside,
  primitives: Rolled[],
  line: string
): string {
  const none = askedGh ? "none" : "gh not asked"
  return [
    `branch: ${local.branch ?? "detached HEAD"}`,
    `uncommitted: ${local.uncommitted}`,
    `upstream: ${local.upstream ?? "none"}, ${local.unpushed} unpushed`,
    `pull request: ${shipped === null ? none : `${shipped.pr.url} ${lineOf(shipped.answer)}`}`,
    ...pullRequestsLines(pullRequests),
    `worktree: ${local.worktree.linked ? `linked at ${local.worktree.path}` : "main checkout"}`,
    `workers: ${workersLine(workers)}`,
    `candidates: ${candidatesLine(candidates)}`,
    `sweep: ${sweepLine(sweep)}`,
    detailsLine(details),
    ...primitivesLine(primitives),
    `${line}${stepsEnding(next)}`
  ].join("\n")
}

function parseCli(argv: string[]): { help: boolean; json: boolean; pullRequests: number[] } {
  const { values, positionals } = readArgs(
    {
      args: argv,
      allowPositionals: true,
      options: {
        help: { type: "boolean", short: "h" },
        json: { type: "boolean" },
        pr: { type: "string", multiple: true }
      }
    },
    USAGE
  )
  if (positionals.length > 0 && values.help !== true) {
    throw usageError(`it takes no argument, not ${JSON.stringify(positionals[0])}`, USAGE)
  }
  const named = values.pr ?? []
  for (const number of named) {
    const problem = namedProblem(number, undefined)
    if (problem !== undefined) {
      throw usageError(`--pr: ${problem}`, USAGE)
    }
  }
  return { help: values.help === true, json: values.json === true, pullRequests: named.map(Number) }
}

/** The remote a push of a new branch goes to: `origin`, else the first remote, null for none. */
function pushRemote(root: string): string | null {
  const remotes = remotesOf(root)
  return remotes.includes("origin") ? "origin" : (remotes[0] ?? null)
}

function report(json: boolean, named: number[]): number {
  const root = findRepository(process.cwd())
  if (root === undefined) {
    throw new CannotRun(`no git repository holds ${process.cwd()}`, "run it from a checkout")
  }
  const read = readLocal(root)
  const { branch, head } = read
  const details = sessionConfig(root)
  const reads = ghReads(details.footprint === "local" ? gateMarks(root) : null)
  // A detached HEAD names no branch for gh to look up, and a repository with no remote has no GitHub.
  const asksGh = branch !== null && remotesOf(root).length > 0
  const shipped = asksGh ? readShipped(root, reads) : null
  const heldHead = shipped !== null && holds(shipped.pr, head)
  const local = standing(root, read, shipped, heldHead)
  // An open pull request can still take the head, and a commit-less repository has nothing to merge.
  const nothingToMerge = heldHead || shipped?.pr.state === "OPEN" || head === null
  let based: string | undefined
  const baseOf = () => (based ??= shipped?.pr.base ?? defaultBranch())
  // A squash leaves the merged commits off the base, and the head may be an update-branch merge never fetched.
  const mergedCommits = shipped?.pr.state === "MERGED" ? shipped.pr.commits : []
  const ahead = asksGh && !nothingToMerge ? aheadOf(root, branch, baseOf, mergedCommits) : null
  const facts: Facts = {
    shipped,
    ahead,
    orphaned: orphanedOf(root, read, shipped, heldHead),
    askedGh: asksGh,
    workers: liveWorkers(),
    candidates: asksGh ? readNext(shipped === null ? null : shipped.pr) : null,
    remote: pushRemote(root)
  }
  if (facts.candidates !== null && "unread" in facts.candidates) {
    process.stderr.write(`dw-sdlc recap: warning: the backlog was not read: ${facts.candidates.unread}\n`)
  }
  const rolled = asksGh ? rollup(root, branch, defaultBranch) : { primitives: [] }
  if ("unread" in rolled) {
    process.stderr.write(`dw-sdlc recap: warning: the Primitives were not read: ${rolled.unread}\n`)
  }
  const candidates: Candidate[] | null =
    facts.candidates !== null && "candidates" in facts.candidates ? facts.candidates.candidates : null
  const close = closeOf(reasonsOf(local, facts))
  const pullRequest =
    shipped === null
      ? null
      : { url: shipped.pr.url, number: shipped.pr.number, state: shipped.pr.state, ...shipped.answer }
  const pullRequests = namedPullRequests(reads, named)
  // The Sweep's plan is read last: its fetch of origin must not move what the verdict above read.
  const sweep = sweepCounts(root)
  const beside: Beside = { sweep, pullRequests, details, next: stepsOf(close.reasons, sweep) }
  const output = json
    ? JSON.stringify(
        {
          ...local,
          askedGh: asksGh,
          pullRequest,
          pullRequests,
          workers: facts.workers,
          primitives: rolled.primitives,
          close,
          candidates,
          sweep,
          details,
          next: beside.next
        },
        null,
        2
      )
    : linesOf(local, facts, beside, rolled.primitives, close.line)
  process.stdout.write(`${output}\n`)
  return close.verdict === "yes" ? 0 : 1
}

export function run(argv: string[]): number {
  const cli = parseCli(argv)
  if (cli.help) {
    process.stdout.write(`${USAGE}\n`)
    return 0
  }
  return report(cli.json, cli.pullRequests)
}
