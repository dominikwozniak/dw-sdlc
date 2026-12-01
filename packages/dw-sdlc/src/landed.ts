// Whether a local branch is Landed: its work is on the base, as the guard's `guard_landed`
// (plugins/sdlc/hooks/lib-git.sh) judges it. The guard keeps its own bash version; docs/adr/0015 says why there
// are two, and the shared table of scenarios, plugins/sdlc/test/landed-scenarios.ts, holds them to one meaning.

import { exec, SLOW_LIMIT_MS, TimedOut } from "./exec.ts"
import { asked, type GitOptions, repositoryFreeEnv } from "./git.ts"

/** The base commits read, newest first: a branch that forked further back is kept rather than read for seconds. */
const SCAN = 5000

/** Only local objects: a partial clone's missing blob is no reason to ask its remote. */
const LOCAL_ONLY = { GIT_NO_LAZY_FETCH: "1" }

/** The time gh has to answer, as the guard gives it. */
const GH_LIMIT_MS = 10_000

const OID = /^[0-9a-f]{40}$/

/** How the work of a commit is on the base: the local objects show it, or a merged pull request of origin has it as head. */
export type Landing = { pullRequest?: number }

/** What `git <args>` prints over local objects only, or undefined when it exits non-zero. */
function answer(root: string, args: string[], options: Omit<GitOptions, "env"> = {}): string | undefined {
  return asked(root, args, { ...options, env: LOCAL_ONLY })
}

/** The patch-id of the whole diff from `from` to `to`; undefined for an empty diff or one git could not finish. */
function patchIdOf(root: string, from: string, to: string): string | undefined {
  const diff = answer(root, ["diff-tree", "-p", "--binary", "--no-renames", from, to], { raw: true })
  if (diff === undefined) {
    return undefined
  }
  const id = answer(root, ["patch-id", "--verbatim"], { input: diff })?.split(" ")[0]
  return id === undefined || id === "" ? undefined : id
}

/** Whether a base commit in `range`, merges aside, has `patch` for the patch-id of its diff. */
function baseHoldsPatch(root: string, range: string, patch: string): boolean {
  // The diffs stream from git to git, never into this process: SCAN commits can print far past a buffer.
  // pipefail: a diff cut short by a missing object fails the scan instead of naming part of the work.
  const pipeline = [
    "set -o pipefail",
    [
      'git -C "$1" rev-list --no-merges --max-count="$2" "$3"',
      'git -C "$1" diff-tree --stdin -p --binary --no-renames 2>/dev/null',
      "git patch-id --verbatim"
    ].join(" | ")
  ].join("; ")
  const result = exec("bash", ["-c", pipeline, "bash", root, String(SCAN), range], {
    env: { ...repositoryFreeEnv(), ...LOCAL_ONLY },
    limitMs: SLOW_LIMIT_MS
  })
  if (result.status !== 0) {
    return false
  }
  return result.stdout.split("\n").some((line) => line.split(" ")[0] === patch)
}

/**
 * Whether the local objects show the work of the commit `tip` on `baseRef`: it is on it, or a base commit
 * since the fork holds its tree or the verbatim patch-id of its whole diff, as a squash merge leaves them.
 */
function isLandedHere(root: string, baseRef: string, tip: string): boolean {
  if (answer(root, ["merge-base", "--is-ancestor", tip, baseRef]) !== undefined) {
    return true
  }
  const fork = answer(root, ["merge-base", tip, baseRef])
  const tree = answer(root, ["rev-parse", `${tip}^{tree}`])
  if (fork === undefined || tree === undefined || tree === answer(root, ["rev-parse", `${fork}^{tree}`])) {
    return false
  }
  const range = `${fork}..${baseRef}`
  const trees = answer(root, ["log", "--format=%T", `--max-count=${SCAN}`, range], { limitMs: SLOW_LIMIT_MS }) ?? ""
  if (trees.split("\n").includes(tree)) {
    return true
  }
  const patch = patchIdOf(root, fork, tip)
  return patch !== undefined && baseHoldsPatch(root, range, patch)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

/** The merged pull requests in gh's `reply` whose head is `tip`, with their merge commits; none from a reply that does not parse. */
function mergedWithHead(reply: string, tip: string): { number: number; merge: string }[] {
  let parsed: unknown
  try {
    parsed = JSON.parse(reply)
  } catch {
    return []
  }
  if (!Array.isArray(parsed)) {
    return []
  }
  return parsed.flatMap((item: unknown) => {
    if (!isRecord(item) || item.state !== "MERGED" || item.headRefOid !== tip || !isRecord(item.mergeCommit)) {
      return []
    }
    const { number } = item
    const merge = item.mergeCommit.oid
    return typeof number === "number" &&
      Number.isSafeInteger(number) &&
      number > 0 &&
      typeof merge === "string" &&
      OID.test(merge)
      ? [{ number, merge }]
      : []
  })
}

/**
 * The number of a merged pull request of origin whose head is `tip` and whose merge commit is on `baseRef`
 * here, as the guard's `guard_merged_pr` asks gh; undefined when gh is absent, fails, outlives its time or
 * names none: no answer leaves the commit not Landed.
 */
function mergedPullRequest(root: string, baseRef: string, tip: string): number | undefined {
  const url = answer(root, ["remote", "get-url", "origin"])
  if (url === undefined) {
    return undefined
  }
  const fields = "state,headRefOid,mergeCommit,number"
  let result: ReturnType<typeof exec>
  try {
    result = exec("gh", ["pr", "list", "-R", url, "--state", "merged", "--search", tip, "--json", fields], {
      cwd: root,
      limitMs: GH_LIMIT_MS
    })
  } catch (error) {
    if (error instanceof TimedOut) {
      return undefined
    }
    throw error
  }
  if (result.error !== undefined || result.status !== 0) {
    return undefined
  }
  return mergedWithHead(result.stdout, tip).find(
    ({ merge }) => answer(root, ["merge-base", "--is-ancestor", merge, baseRef]) !== undefined
  )?.number
}

/**
 * How the work of the commit `tip` is on `baseRef`, or undefined when it is not: the local objects show it,
 * else gh names a merged pull request of origin whose head is `tip`. GitHub is asked only when the objects say no.
 */
export function landingOf(root: string, baseRef: string, tip: string): Landing | undefined {
  if (isLandedHere(root, baseRef, tip)) {
    return {}
  }
  const pullRequest = mergedPullRequest(root, baseRef, tip)
  return pullRequest === undefined ? undefined : { pullRequest }
}

/** Whether the work of the local `branch` is on `baseRef`; see `landingOf`. */
export function isLanded(root: string, baseRef: string, branch: string): boolean {
  const ref = `refs/heads/${branch}`
  if (answer(root, ["check-ref-format", ref]) === undefined) {
    return false
  }
  const tip = answer(root, ["rev-parse", "--verify", "-q", `${ref}^{commit}`])
  return tip !== undefined && landingOf(root, baseRef, tip) !== undefined
}

/** The Sweep's words for work Landed on `base`, naming the pull request it went through when GitHub said so. */
export function landedOn(base: string, { pullRequest }: Landing): string {
  return pullRequest === undefined ? `Landed on ${base}` : `Landed on ${base} through pull request #${pullRequest}`
}
