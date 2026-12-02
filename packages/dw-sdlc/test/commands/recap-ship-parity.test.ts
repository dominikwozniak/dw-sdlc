// recap's pull request answer is the one `dw-sdlc pr ship` would answer for the same pull request and checkout.

import assert from "node:assert/strict"
import { join } from "node:path"
import { describe, it } from "node:test"

import { COMMITTED_FILE } from "../../src/agentic-config.ts"
import { commit, git, runBin, scratch, writeJson } from "../harness.ts"
import { type Context, fakeGh, GREEN, HEAD, type Pr, RUN, type Response, served } from "../pr-harness.ts"

const FOUND: Response = { stdout: JSON.stringify({ url: "https://github.com/byarcadia-app/foundation/pull/40" }) }
const FAILING: Context = { kind: "run", name: "Check", state: "FAILURE", link: RUN, startedAt: "2026-10-31T11:01:00Z" }

/** A clone of a bare remote, on branch `feat` pushed with one commit. */
function checkout(): string {
  const remote = scratch("remote")
  git(remote, "init", "-q", "--bare", "-b", "main")
  const root = join(scratch("clone"), "checkout")
  git(remote, "clone", "-q", remote, root)
  git(root, "symbolic-ref", "HEAD", "refs/heads/main")
  writeJson(join(root, COMMITTED_FILE), { pr: { merge: "ask" } })
  git(root, "add", COMMITTED_FILE)
  commit(root, "-m", "init")
  git(root, "push", "-q", "-u", "origin", "main")
  git(root, "switch", "-q", "-c", "feat")
  commit(root, "--allow-empty", "-m", "change")
  git(root, "push", "-q", "-u", "origin", "feat")
  return root
}

const head = (root: string): string => git(root, "rev-parse", "HEAD").trim()

/** The fields of an Answer both commands print, from `command --json` against `pr`. */
function answerOf(root: string, pr: Pr, command: string[], pick: (document: Record<string, unknown>) => unknown) {
  const gh = fakeGh({ commands: { "pr view": FOUND }, graphql: [served(pr)] })
  const run = runBin([...command, "--json"], root, gh.env)
  assert.notEqual(run.stdout, "", `${command.join(" ")}: exit ${run.status}: ${run.stderr}`)
  const answer = pick(JSON.parse(run.stdout) as Record<string, unknown>) as Record<string, unknown>
  return { status: answer.status, action: answer.action, actor: answer.actor, next: answer.next }
}

function same(root: string, pr: Pr): void {
  const ship = answerOf(root, pr, ["pr", "ship"], (document) => document)
  const recap = answerOf(root, pr, ["recap"], (document) => document.pullRequest)
  assert.deepEqual(recap, ship)
}

describe("recap answers the pull request's Action as pr ship does", () => {
  it("on the branch at its head", () => {
    const root = checkout()
    same(root, { ...GREEN, branch: "feat", head: head(root), checks: [FAILING] })
  })

  it("on the branch behind its head", () => {
    const root = checkout()
    same(root, { ...GREEN, branch: "feat", head: HEAD, history: [{ oid: head(root) }], checks: [FAILING] })
  })

  it("on the branch with a commit the pull request lacks", () => {
    const root = checkout()
    const pr: Pr = { ...GREEN, branch: "feat", head: head(root), checks: [FAILING] }
    commit(root, "--allow-empty", "-m", "not pushed")
    same(root, pr)
  })

  it("merged, the branch still on the remote", () => {
    const root = checkout()
    const pr: Pr = {
      ...GREEN,
      branch: "feat",
      head: head(root),
      state: "MERGED",
      mergeable: "UNKNOWN",
      mergeStateStatus: "UNKNOWN",
      mergeCommit: "b04365ad73c61edcf175d9c5632740eb13fd2e4d"
    }
    same(root, pr)
  })
})
