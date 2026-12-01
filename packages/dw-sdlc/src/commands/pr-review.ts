// `dw-sdlc pr review`: reads what `/sdlc-pr-review` needs to review a pull request, the change, its level
// and its lenses, and with --post publishes the review it wrote as one GitHub review whose threads hold
// the merge. The Ship script reads nothing of it but the threads.

import { findRepository, resolveConfig } from "../agentic-config.ts"
import { CannotRun, readArgs, usageError } from "../cannot-run.ts"
import { SLOW_LIMIT_MS } from "../exec.ts"
import { asked, git } from "../git.ts"
import { type NextStep, stepsEnding } from "../next-step.ts"
import { gh, namedProblem, said } from "../pr/read.ts"
import { waitClock } from "../pr/wait.ts"
import { type Change, primitivesDiff } from "../primitives-diff.ts"
import { parsed, readReview, postReview, type ViewedPr, parseView, reviewBodies } from "../review-post.ts"
import {
  autoLevel,
  type ChangedFile,
  changedFiles,
  headRanges,
  isLockfile,
  lastReviewed,
  type Lens,
  type Level,
  LEVELS,
  lensesOf,
  linesOf,
  type Ranges,
  withoutLockfiles
} from "../review-scope.ts"
import { shellLine } from "../shell-line.ts"

export const summary =
  "read a pull request's change for /sdlc-pr-review, its level and lenses; --post publishes the review"

/** How long --post waits for GitHub to see a pushed head: POLLS looks, POLL_SECONDS apart. */
const POLLS = 10
const POLL_SECONDS = 3

const USAGE = `Usage: dw-sdlc pr review [<n>] [-R owner/name] [--level light|standard|deep] [--reviewer <skill>] [--json]
       dw-sdlc pr review [<n>] [-R owner/name] --post <file> --reviewed <sha> [--json]

Reads, for the pull request <n> names or the checked-out branch's own, what /sdlc-pr-review needs. The
checkout must hold the pull request's head: the lenses read its files and its fixes land on it.
  pullRequest  number, url, title, repo, base, head, the issues it closes, and its body as the stated intent
  mode         full; recheck when an earlier review this command posted read a head the branch still
               holds on the same base, and no --level and no --reviewer is given: it reads the commits
               since that head;
               reviewed when that head is the head now, so there is nothing new to read
  since        the head the earlier review read, null for none; earlierReview holds its body on a re-check
  level        light, standard or deep, and why: --level, else auto, standard past 100 changed lines
               (lockfiles left out) or on a workflow, a hook, a schema or a migration, else light
  lenses       the subagents the review spawns: light alone; correctness and canon from standard up, with
               reviewer when one is set; at deep second-pass too, which starts once the others have
               reported; recheck alone on a re-check
  reviewer     --reviewer, else review.skill of the config, else null; the config's runs from standard up
  diff         the git diff command every lens runs, its lines, and each file with its changed head ranges;
               lockfiles are left out of the command and the files, as the level count leaves them
  standards    the written rules tracked at the root: AGENTS.md, CODING_STANDARDS.md, CONTRIBUTING.md
  primitives   the Primitives the change touches, each with its docs; null with no catalogue, and with an
               invalid one, whose problems primitivesProblem names

--post <file> publishes the review in <file>, JSON { body, threads: [{ path, line, body }] }, as one
COMMENT review on the head: the body with the marker naming --reviewed, the head the review read, and
each thread on its line. A thread off the head's changed lines stops it before anything posts. When the
checkout's HEAD descends from the head GitHub reports, a push GitHub has not seen yet, it looks every
${POLL_SECONDS} s for up to ${POLLS * POLL_SECONDS} s for the pushed head, then posts; past that it exits 2.

One line a field, ending with the next steps, each marked agent or dev. With --json one document:
{ details, next }.

Exit 0 with the answer, 2 when it cannot run: no open pull request, the checkout not at its head, or its
pushed head unseen by GitHub past the wait, a thread off the changed lines, the fetch or gh failing. Under --json exit 2 prints { error, remedy,
performed } on stdout; performed is empty: nothing was posted, so the call is repeated safely.`

type Cli = {
  help: boolean
  json: boolean
  number: string | undefined
  repo: string | undefined
  level: Level | undefined
  reviewer: string | undefined
  post: { file: string; reviewed: string } | undefined
}

function parseCli(argv: string[]): Cli {
  const { values, positionals } = readArgs(
    {
      args: argv,
      allowPositionals: true,
      options: {
        help: { type: "boolean", short: "h" },
        json: { type: "boolean" },
        repo: { type: "string", short: "R" },
        level: { type: "string" },
        reviewer: { type: "string" },
        post: { type: "string" },
        reviewed: { type: "string" }
      }
    },
    USAGE
  )
  if (values.help === true) {
    return {
      help: true,
      json: false,
      number: undefined,
      repo: undefined,
      level: undefined,
      reviewer: undefined,
      post: undefined
    }
  }
  if (positionals.length > 1) {
    throw usageError(`one pull request at a time, not ${positionals.join(" ")}`, USAGE)
  }
  const [number] = positionals
  const problem = namedProblem(number, values.repo)
  if (problem !== undefined) {
    throw usageError(problem, USAGE)
  }
  const level = LEVELS.find((name) => name === values.level)
  if (values.level !== undefined && level === undefined) {
    throw usageError(`--level takes ${LEVELS.join(", ")}, not ${JSON.stringify(values.level)}`, USAGE)
  }
  const { post, reviewed } = values
  if ((post === undefined) !== (reviewed === undefined)) {
    throw usageError("--post and --reviewed go together", USAGE)
  }
  if (reviewed !== undefined && !/^[0-9a-f]{40}$/.test(reviewed)) {
    throw usageError(`--reviewed takes a full commit sha, not ${JSON.stringify(reviewed)}`, USAGE)
  }
  if (post !== undefined && (level !== undefined || values.reviewer !== undefined)) {
    throw usageError("--post takes no --level and no --reviewer", USAGE)
  }
  return {
    help: false,
    json: values.json === true,
    number,
    repo: values.repo,
    level,
    reviewer: values.reviewer,
    post: post === undefined || reviewed === undefined ? undefined : { file: post, reviewed }
  }
}

const VIEW_FIELDS = "number,url,title,body,state,baseRefName,headRefOid,closingIssuesReferences"

/** The open pull request the call names; none open stops the command with the way to open one. */
function viewPr({ number, repo }: Pick<Cli, "number" | "repo">): ViewedPr {
  const named = [...(number === undefined ? [] : [number]), ...(repo === undefined ? [] : ["-R", repo])]
  const viewed = gh(["pr", "view", ...named, "--json", VIEW_FIELDS])
  if (viewed.status !== 0) {
    throw new CannotRun(`no pull request to review: ${said(viewed.stderr)}`, "open one with /sdlc-pr-open")
  }
  const { state, ...pr } = parsed(() => parseView(viewed.stdout))
  if (state !== "OPEN") {
    throw new CannotRun(`pull request #${pr.number} is ${state.toLowerCase()}, not open`, "review an open pull request")
  }
  return pr
}

/** The checkout's root, holding the pull request's head, with the base fetched and its merge-base with the head. */
function checkoutAt(pr: ViewedPr): { root: string; mergeBase: string } {
  const root = findRepository(process.cwd())
  if (root === undefined) {
    throw new CannotRun(`no git repository holds ${process.cwd()}`, "run it from a checkout of the pull request")
  }
  const head = asked(root, ["rev-parse", "HEAD"])
  if (head !== pr.head) {
    throw new CannotRun(
      `the checkout's HEAD ${head?.slice(0, 7) ?? "none"} is not the head ${pr.head.slice(0, 7)} of #${pr.number}`,
      `push the commits, or check its head out with gh pr checkout ${pr.number}, then call again`
    )
  }
  const fetched = git(root, ["fetch", "--quiet", "origin", pr.base], { limitMs: SLOW_LIMIT_MS })
  if ("error" in fetched) {
    throw new CannotRun(`git fetch origin ${pr.base} failed: ${fetched.said}`, "check the network, then call again")
  }
  const mergeBase = asked(root, ["merge-base", `origin/${pr.base}`, "HEAD"])
  if (mergeBase === undefined) {
    throw new CannotRun(`the head shares no history with origin/${pr.base}`, "check the pull request's base")
  }
  return { root, mergeBase }
}

/**
 * The pull request as GitHub reports it for a post. A checkout whose HEAD descends from the reported head was
 * pushed a moment ago: look again, {@link POLL_SECONDS} apart, until GitHub reports the pushed head or
 * {@link POLLS} looks are spent, which stops the call. Any other head stops it in {@link checkoutAt}.
 */
function pushedPr(cli: Cli): ViewedPr {
  const viewed = viewPr(cli)
  const root = findRepository(process.cwd())
  const head = root === undefined ? undefined : asked(root, ["rev-parse", "HEAD"])
  if (root === undefined || head === undefined || head === viewed.head) {
    return viewed
  }
  if ("error" in git(root, ["merge-base", "--is-ancestor", viewed.head, head])) {
    return viewed
  }
  const clock = waitClock()
  let pr = viewed
  for (let look = 0; look < POLLS && pr.head !== head; look++) {
    clock.pass(POLL_SECONDS)
    pr = viewPr(cli)
  }
  if (pr.head !== head) {
    throw new CannotRun(
      `GitHub still reports the head ${pr.head.slice(0, 7)} of #${pr.number}, not the pushed ${head.slice(0, 7)}, after ${POLLS * POLL_SECONDS} s`,
      "check the push reached GitHub, then call again"
    )
  }
  return pr
}

/** The files `from..HEAD` changes, with their lines and changed head ranges. */
function filesSince(root: string, from: string): { files: ChangedFile[]; ranges: Ranges } {
  const numstat = git(root, ["diff", "--numstat", "--no-renames", from, "HEAD"])
  const zero = git(root, ["diff", "-U0", "--no-renames", "--no-color", from, "HEAD"], { raw: true })
  if ("error" in numstat || "error" in zero) {
    throw new CannotRun(`git diff ${from.slice(0, 7)} HEAD failed`, "check the repository with git status")
  }
  const ranges = headRanges(zero.out)
  return { files: changedFiles(numstat.out, ranges), ranges }
}

/** The last review this command posted on the pull request: the head it read and its body, null for none. */
function earlierReview(pr: ViewedPr): { sha: string; body: string } | null {
  const listed = gh(["api", "--paginate", "--slurp", `repos/${pr.repo}/pulls/${pr.number}/reviews`])
  if (listed.status !== 0) {
    throw new CannotRun(
      `gh api could not list the reviews: ${said(listed.stderr)}`,
      "check gh auth status, then call again"
    )
  }
  return lastReviewed(parsed(() => reviewBodies(listed.stdout)))
}

type Mode =
  | { mode: "full"; since: string | null; why: string | null }
  | { mode: "recheck" | "reviewed"; since: string; why: null }

/** What a call asks for in so many words: a level, a reviewer, or both; null when it names neither. */
function askedFor({ level, reviewer }: Pick<Cli, "level" | "reviewer">): string | null {
  const flags = [
    ...(level === undefined ? [] : [`--level ${level}`]),
    ...(reviewer === undefined ? [] : [`--reviewer ${reviewer}`])
  ]
  return flags.length === 0 ? null : `${flags.join(" and ")} ${flags.length === 1 ? "asks" : "ask"} for a full review`
}

/** Full, re-check or already reviewed: from the earlier review, what the call asked and whether the base moved under it. */
function modeOf(
  root: string,
  pr: ViewedPr,
  mergeBase: string,
  earlier: string | null,
  call: Pick<Cli, "level" | "reviewer">
): Mode {
  if (earlier === null) {
    return { mode: "full", since: null, why: null }
  }
  const asks = askedFor(call)
  if (asks !== null) {
    return { mode: "full", since: earlier, why: asks }
  }
  if (earlier === pr.head) {
    return { mode: "reviewed", since: earlier, why: null }
  }
  if ("error" in git(root, ["merge-base", "--is-ancestor", earlier, "HEAD"])) {
    return { mode: "full", since: earlier, why: `the branch no longer holds ${earlier.slice(0, 7)}: rebased` }
  }
  if (asked(root, ["merge-base", `origin/${pr.base}`, earlier]) !== mergeBase) {
    return { mode: "full", since: earlier, why: `the base moved since the review of ${earlier.slice(0, 7)}` }
  }
  return { mode: "recheck", since: earlier, why: null }
}

// CLAUDE.md is left out: where it is no link to AGENTS.md, Claude Code loads it into every lens already.
const STANDARDS = ["AGENTS.md", "CODING_STANDARDS.md", "CONTRIBUTING.md"]

/** The Primitives the change touches; null with no catalogue, or with the problems of an invalid one. */
function primitivesOf(root: string, base: string): { primitives: Change[] | null; problem: string | null } {
  const answer = primitivesDiff(root, `origin/${base}`)
  if ("primitives" in answer) {
    return { primitives: answer.primitives, problem: null }
  }
  return { primitives: null, problem: "problems" in answer ? answer.problems.join("; ") : null }
}

type Answer = {
  pullRequest: Omit<ViewedPr, "body"> & { intent: string }
  mode: Mode["mode"]
  since: string | null
  modeReason: string | null
  level: Level
  levelReason: string
  lenses: Lens[]
  reviewer: string | null
  earlierReview: string | null
  diff: { command: string; lines: number; files: ChangedFile[] }
  standards: string[]
  primitives: Change[] | null
  primitivesProblem: string | null
}

function nextOf({ pullRequest, mode }: Answer): NextStep[] {
  const { number, repo, head } = pullRequest
  if (mode === "reviewed") {
    return [{ by: "dev", run: "/sdlc-pr-ship" }]
  }
  const post = shellLine(["dw-sdlc", "pr", "review", String(number), "-R", repo, "--post"])
  return [
    {
      by: "agent",
      do: "spawn each lens of details.lenses but second-pass in one message, then second-pass once they have reported: a fresh subagent on opus, its brief from the skill filled with details"
    },
    {
      by: "agent",
      do: "check each candidate at its file:line, keep what this change causes, give each row its Sev and Rec, and show the report"
    },
    { by: "agent", do: "take the dev's choice, or under a Brief every fix row; fix, run the Gate, commit and push" },
    { by: "agent", run: `${post} <file> --reviewed ${head} --json` }
  ]
}

/** The diff every lens runs: each changed lockfile out of the command, as an `:(exclude)` pathspec, and out of the files. */
function diffOf(from: string, head: string, files: ChangedFile[]): Answer["diff"] {
  const lockfiles = files.filter(({ path }) => isLockfile(path)).map(({ path }) => `:(exclude)${path}`)
  const pathspecs = lockfiles.length === 0 ? [] : ["--", ".", ...lockfiles]
  return {
    command: shellLine(["git", "diff", from, head, ...pathspecs]),
    lines: linesOf(files),
    files: withoutLockfiles(files)
  }
}

function read(cli: Cli): Answer {
  const pr = viewPr(cli)
  const { root, mergeBase } = checkoutAt(pr)
  const { config } = resolveConfig(root)
  const earlier = earlierReview(pr)
  const mode = modeOf(root, pr, mergeBase, earlier?.sha ?? null, cli)
  const from = mode.mode === "recheck" ? mode.since : mergeBase
  const { files } = filesSince(root, from)
  const whole = from === mergeBase ? files : filesSince(root, mergeBase).files
  const picked = cli.level === undefined ? autoLevel(whole) : { level: cli.level, reason: "set by --level" }
  const skill = cli.reviewer ?? config.review.skill
  const reviewer = skill === undefined ? null : cli.reviewer === undefined ? "config" : "named"
  const lenses: Lens[] =
    mode.mode === "recheck" ? ["recheck"] : mode.mode === "reviewed" ? [] : lensesOf(picked.level, reviewer)
  const { body, ...rest } = pr
  const touched = primitivesOf(root, pr.base)
  return {
    pullRequest: { ...rest, intent: body },
    mode: mode.mode,
    since: mode.since,
    modeReason: mode.why,
    level: picked.level,
    levelReason: picked.reason,
    lenses,
    reviewer: skill ?? null,
    earlierReview: mode.mode === "recheck" ? (earlier?.body ?? null) : null,
    diff: diffOf(from, pr.head, files),
    standards: STANDARDS.filter((file) => asked(root, ["ls-files", "--error-unmatch", file]) !== undefined),
    primitives: touched.primitives,
    primitivesProblem: touched.problem
  }
}

function plainLines({
  pullRequest: pr,
  mode,
  since,
  modeReason,
  level,
  levelReason,
  lenses,
  reviewer,
  diff
}: Answer): string[] {
  const reading =
    mode === "full"
      ? `full review${modeReason === null ? "" : `: ${modeReason}`}`
      : `${mode === "recheck" ? "re-check" : "reviewed"} since ${since?.slice(0, 7) ?? "none"}`
  return [
    `#${pr.number} ${pr.url}, base ${pr.base}, head ${pr.head.slice(0, 7)}`,
    reading,
    `level ${level} (${levelReason}), lenses ${lenses.length === 0 ? "none" : lenses.join(", ")}`,
    `reviewer ${reviewer ?? "none"}`,
    `${diff.files.length} files, ${diff.lines} lines: ${diff.command}`
  ]
}

function print(json: boolean, details: unknown, lines: string[], next: NextStep[]): void {
  if (json) {
    process.stdout.write(`${JSON.stringify({ details, next }, null, 2)}\n`)
    return
  }
  const last = lines.pop() ?? ""
  process.stdout.write(`${[...lines, `${last}${stepsEnding(next)}`].join("\n")}\n`)
}

export function run(argv: string[]): number {
  const cli = parseCli(argv)
  if (cli.help) {
    process.stdout.write(`${USAGE}\n`)
    return 0
  }
  if (cli.post !== undefined) {
    const review = readReview(cli.post.file)
    const pr = pushedPr(cli)
    const { root, mergeBase } = checkoutAt(pr)
    const reviewed = cli.post.reviewed
    const posted = postReview(root, pr, review, { reviewed, ranges: filesSince(root, mergeBase).ranges })
    const next: NextStep[] = [{ by: "dev", run: "/sdlc-pr-ship" }]
    print(cli.json, posted, [`posted ${posted.url}, ${posted.threads} thread(s)`], next)
    return 0
  }
  const answer = read(cli)
  print(cli.json, answer, plainLines(answer), nextOf(answer))
  return 0
}
