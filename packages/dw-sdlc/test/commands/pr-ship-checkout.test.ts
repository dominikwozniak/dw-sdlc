// `dw-sdlc pr ship` checks the local checkout before it hands the agent a fix: behind the head it puts
// `git pull --rebase` first in next, with commits on top of it `git push`, on another branch or diverged
// from the head it parks wrong-checkout, and under -R from elsewhere it checks nothing.

import assert from "node:assert/strict"
import { join } from "node:path"
import { describe, it } from "node:test"

import { COMMITTED_FILE } from "../../src/agentic-config.ts"
import { commit, git, repo, runBin, scratch, writeJson } from "../harness.ts"
import { type Context, fakeGh, GREEN, HEAD, type Pr, RUN, type Response, served } from "../pr-harness.ts"

const REPOSITORY = "byarcadia-app/foundation"
const URL = `https://github.com/${REPOSITORY}/pull/40`
const FOUND: Response = { stdout: JSON.stringify({ url: URL }) }
const PULL = { by: "agent", run: "git pull --rebase" }
const FIX = {
  by: "agent",
  do: "read each failing check's log under details.checks, fix the cause, then git push"
}

const FAILING: Context = { kind: "run", name: "Check", state: "FAILURE", link: RUN, startedAt: "2026-10-31T11:01:00Z" }
const PASSING: Context = { ...FAILING, state: "SUCCESS" }

/** A clone of a bare remote on main, then branch `feat/example` pushed with one commit. */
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
  git(root, "switch", "-q", "-c", "feat/example")
  commit(root, "--allow-empty", "-m", "change")
  git(root, "push", "-q", "-u", "origin", "feat/example")
  return root
}

function head(root: string): string {
  return git(root, "rev-parse", "HEAD").trim()
}

/** `pr ship --json` from `cwd` for a pull request of `pr`, CI failing unless `pr` says otherwise. */
function ship(cwd: string, pr: Pr, args: string[] = []) {
  const gh = fakeGh({ commands: { "pr view": FOUND }, graphql: [served(pr)] })
  const run = runBin(["pr", "ship", ...args, "--json"], cwd, gh.env)
  assert.notEqual(run.stdout, "", `no document; exit ${run.status}: ${run.stderr}`)
  return { run, document: JSON.parse(run.stdout) as Record<string, unknown>, calls: gh.calls() }
}

const failing = (root: string): Pr => ({ ...GREEN, head: head(root), checks: [FAILING] })

describe("dw-sdlc pr ship checks the checkout before it hands the agent a fix", () => {
  it("leaves next as the row gives it on the pull request's branch at its head", () => {
    const root = checkout()
    const { run, document } = ship(root, failing(root))
    assert.equal(run.status, 10, run.stderr)
    assert.equal(document.action, "fix-ci")
    assert.deepEqual(document.next, [FIX])
  })

  it("puts git pull --rebase first in next on the pull request's branch behind its head", () => {
    const root = checkout()
    const behind = head(root)
    const pr: Pr = { ...failing(root), head: HEAD, history: [{ oid: behind }] }
    const { run, document } = ship(root, pr)
    assert.equal(run.status, 10, run.stderr)
    assert.equal(document.action, "fix-ci")
    assert.deepEqual(document.next, [PULL, FIX])
  })

  it("puts it first before a conflict's own steps, and leaves each blocker's next alone", () => {
    const root = checkout()
    const pr: Pr = { ...failing(root), head: HEAD, history: [{ oid: head(root) }], mergeable: "CONFLICTING" }
    const { document } = ship(root, pr)
    assert.equal(document.action, "fix-conflicts")
    const next = document.next as unknown[]
    assert.deepEqual(next[0], PULL)
    assert.equal(next.length, 3)
    const [blocker] = document.blockers as { action: string; next: unknown[] }[]
    assert.equal(blocker?.action, "fix-ci")
    assert.deepEqual(blocker?.next, [
      { by: "agent", do: "read each failing check's log under details.checks, fix the cause, in the same push" }
    ])
  })

  it("parks wrong-checkout on another branch, with the dev's git switch as its one step", () => {
    const root = checkout()
    const pr = failing(root)
    git(root, "switch", "-q", "main")
    const { run, document } = ship(root, pr)
    assert.equal(run.status, 30, run.stderr)
    assert.equal(document.status, "park")
    assert.equal(document.action, "wrong-checkout")
    assert.equal(document.actor, "dev")
    assert.deepEqual(document.next, [{ by: "dev", run: "git switch feat/example" }])
    assert.equal(
      document.reason,
      `the checkout is on main, not on feat/example at ${pr.head.slice(0, 7)}, the branch of the pull request`
    )
    assert.deepEqual(document.blockers, [])
  })

  it("parks wrong-checkout on a detached HEAD", () => {
    const root = checkout()
    const pr = failing(root)
    git(root, "switch", "-q", "--detach")
    const { run, document } = ship(root, pr)
    assert.equal(run.status, 30, run.stderr)
    assert.equal(document.action, "wrong-checkout")
    assert.match(String(document.reason), /^the checkout is on a detached HEAD, not on feat\/example/)
  })

  it("puts git push first in next on the pull request's branch with commits on top of its head", () => {
    const root = checkout()
    const pr = failing(root)
    commit(root, "--allow-empty", "-m", "not pushed")
    const { run, document } = ship(root, pr)
    assert.equal(run.status, 10, run.stderr)
    assert.equal(document.action, "fix-ci")
    assert.deepEqual(document.next, [{ by: "agent", run: "git push" }, FIX])
  })

  it("parks wrong-checkout on the pull request's branch diverged from its head, the side that wins the dev's", () => {
    const root = checkout()
    const pr: Pr = { ...failing(root), history: [{ oid: git(root, "rev-parse", "HEAD~1").trim() }] }
    git(root, "reset", "-q", "--hard", "HEAD~1")
    commit(root, "--allow-empty", "-m", "another change")
    const { run, document } = ship(root, pr)
    assert.equal(run.status, 30, run.stderr)
    assert.equal(document.action, "wrong-checkout")
    assert.deepEqual(document.next, [
      {
        by: "dev",
        do: "pick the side that wins: git pull --rebase keeps both, git push --force-with-lease the checkout's"
      }
    ])
    assert.equal(
      document.reason,
      `the checkout on feat/example at ${head(root).slice(0, 7)} has diverged from ${pr.head.slice(0, 7)}, the head of the pull request`
    )
  })

  it("puts git pull --rebase first behind a head past the pull request's last 100 commits, never diverged", () => {
    const root = checkout()
    commit(root, "--allow-empty", "-m", "one")
    commit(root, "--allow-empty", "-m", "two")
    const pr = failing(root)
    git(root, "reset", "-q", "--hard", "HEAD~2")
    const { run, document } = ship(root, pr)
    assert.equal(run.status, 10, run.stderr)
    assert.deepEqual([document.action, document.next], ["fix-ci", [PULL, FIX]])
  })

  it("puts git pull --rebase first when the clone has not fetched the head, which the pull fetches", () => {
    const root = checkout()
    commit(root, "--allow-empty", "-m", "not pushed")
    const { run, document } = ship(root, { ...failing(root), head: HEAD })
    assert.equal(run.status, 10, run.stderr)
    assert.deepEqual([document.action, document.next], ["fix-ci", [PULL, FIX]])
  })

  it("takes a branch pushed under the pull request's branch name for its branch", () => {
    const root = checkout()
    git(root, "switch", "-q", "-c", "local-name")
    git(root, "push", "-q", "-u", "origin", "local-name:feat/example")
    const { run, document } = ship(root, failing(root))
    assert.equal(run.status, 10, run.stderr)
    assert.deepEqual(document.next, [FIX])
  })

  it("pushes a branch pushed under the pull request's branch name to that name, where a bare git push refuses", () => {
    const root = checkout()
    git(root, "switch", "-q", "-c", "local-name")
    git(root, "push", "-q", "-u", "origin", "local-name:feat/example")
    const pr = failing(root)
    commit(root, "--allow-empty", "-m", "not pushed")
    const { run, document } = ship(root, pr)
    assert.equal(run.status, 10, run.stderr)
    const push = { by: "agent", run: "git push origin HEAD:feat/example" }
    assert.deepEqual(document.next, [push, FIX])
    assert.throws(() => git(root, "push", "-q"))
    git(root, ...push.run.split(" ").slice(1))
    assert.equal(git(root, "rev-parse", "origin/feat/example").trim(), head(root))
  })

  it("checks nothing under -R from a directory outside the repository", () => {
    const root = checkout()
    const pr = failing(root)
    git(root, "switch", "-q", "main")
    const outside = scratch("outside")
    const { run, document, calls } = ship(outside, pr, ["40", "-R", REPOSITORY])
    assert.equal(run.status, 10, run.stderr)
    assert.equal(document.action, "fix-ci")
    assert.deepEqual(document.next, [FIX])
    assert.deepEqual(
      calls.map(([command]) => command),
      ["auth", "api"]
    )
  })

  it("checks nothing under -R from another checkout of the repository", () => {
    const root = checkout()
    const pr = failing(root)
    git(root, "switch", "-q", "main")
    const { run, document } = ship(root, pr, ["40", "-R", REPOSITORY])
    assert.equal(run.status, 10, run.stderr)
    assert.deepEqual(document.next, [FIX])
  })

  it("checks nothing outside a repository when the call names no repository to read from", () => {
    const outside = repo({ git: false })
    const { run, document } = ship(outside, { ...GREEN, checks: [FAILING] }, ["40"])
    assert.equal(run.status, 10, run.stderr)
    assert.deepEqual(document.next, [FIX])
  })

  it("leaves an answer that hands the agent nothing to the pull request alone", () => {
    const root = checkout()
    git(root, "switch", "-q", "main")
    const pr: Pr = { ...GREEN, head: head(root), checks: [PASSING] }
    const { run, document } = ship(root, pr)
    assert.equal(run.status, 30, run.stderr)
    assert.equal(document.action, "ready-to-merge")
  })

  it("names wrong-checkout in --help", () => {
    const run = runBin(["pr", "ship", "--help"], repo(), {})
    assert.equal(run.status, 0, run.stderr)
    assert.match(run.stdout, /wrong-checkout/)
    assert.match(run.stdout, /git pull --rebase/)
  })
})
