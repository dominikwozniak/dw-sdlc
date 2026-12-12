// `dw-sdlc recap --json` beside the close verdict: `sweep`, `pullRequests`, `details` and `next`, with the bin
// spawned on a throwaway clone of a bare repository and its linked worktree, a fake gh and a fake hc first on
// PATH. Nothing the Sweep would remove is removed.

import assert from "node:assert/strict"
import { delimiter, join } from "node:path"
import { describe, it } from "node:test"

import { COMMITTED_FILE, LOCAL_FILE } from "../../src/agentic-config.ts"
import { commit, git, runBin, scratch, writeJson } from "../harness.ts"
import { fakeHerdr, listing, type Listed, terminal } from "../hc-harness.ts"
import { fakeGh, GREEN, type Pr, type Response, type Scenario, served } from "../pr-harness.ts"

const NO_PR: Response = { exit: 1, stderr: 'no pull requests found for branch "feat"\n' }
const MAIN: Response = { stdout: JSON.stringify({ defaultBranchRef: { name: "main" } }) }
const noPr: Scenario = { commands: { "pr view": NO_PR, "repo view": MAIN } }

type Step = { by: string; run: string } | { by: string; do: string }
type Named =
  | { number: number; url: string; state: string; mergedAt: string | null; checks: { name: string; bucket: string }[] }
  | { number: number; unread: string }
type Document = {
  sweep: Record<string, number> | { unread: string } | null
  pullRequests: Named[]
  details: {
    footprint: string
    worker: { command: string; model: string; effort: string }
    gate: { command: string | null }
    briefDir?: string
  }
  next: Step[]
  close: { verdict: string; reasons: { id: string; run?: string }[] }
}

/** A clone of a bare repository, on main at one pushed commit. */
function clone(): string {
  const remote = scratch("remote")
  git(remote, "init", "-q", "--bare", "-b", "main")
  const root = join(scratch("clone"), "checkout")
  git(remote, "clone", "-q", remote, root)
  git(root, "symbolic-ref", "HEAD", "refs/heads/main")
  commit(root, "--allow-empty", "-m", "init")
  git(root, "push", "-q", "-u", "origin", "main")
  return root
}

function recap(cwd: string, scenario: Scenario, ...flags: string[]): { status: number; doc: Document; stderr: string } {
  const run = runBin(["recap", "--json", ...flags], cwd, fakeGh(scenario).env)
  assert.notEqual(run.status, 2, run.stderr)
  return { status: run.status, doc: JSON.parse(run.stdout) as Document, stderr: run.stderr }
}

function branches(root: string): string[] {
  return git(root, "for-each-ref", "--format=%(refname:short)", "refs/heads").trim().split("\n").toSorted()
}

describe("dw-sdlc recap, sweep", () => {
  it("counts what a Sweep would remove by kind, a worktree's branch with its branch, and removes nothing", () => {
    const root = clone()
    git(root, "branch", "merged-a")
    git(root, "branch", "merged-b")
    const tree = join(scratch("linked"), "tree")
    git(root, "worktree", "add", "-q", "-b", "merged-c", tree)
    const before = branches(root)
    const { doc } = recap(root, noPr)
    assert.deepEqual(doc.sweep, { worktree: 1, branch: 3 })
    assert.deepEqual(doc.next, [{ by: "dev", run: "/sdlc-sweep" }])
    assert.deepEqual(branches(root), before)
    assert.match(git(root, "worktree", "list"), /tree/)
  })

  it("is empty when nothing would go, and names no Sweep step", () => {
    const { doc } = recap(clone(), noPr)
    assert.deepEqual(doc.sweep, {})
    assert.deepEqual(doc.next, [])
  })

  it("is null in a linked worktree, where the Sweep refuses, and names no Sweep step", () => {
    const root = clone()
    git(root, "branch", "merged-a")
    const tree = join(scratch("linked"), "tree")
    git(root, "worktree", "add", "-q", "-b", "feat", tree)
    commit(tree, "--allow-empty", "-m", "change")
    git(tree, "push", "-q", "-u", "origin", "feat")
    const pr = { ...GREEN, head: git(tree, "rev-parse", "HEAD").trim(), branch: "feat" }
    const { doc } = recap(tree, withPr(pr))
    assert.equal(doc.sweep, null)
    assert.deepEqual(
      doc.next.filter((step) => "run" in step && step.run === "/sdlc-sweep"),
      []
    )
  })

  it("says why it could not read the Sweep, and the Recap goes on", () => {
    const root = clone()
    // A fetch would set origin/HEAD again; with it off, the Sweep has no base to read.
    git(root, "config", "remote.origin.followRemoteHEAD", "never")
    git(root, "remote", "set-head", "origin", "-d")
    const { doc, status } = recap(root, noPr)
    assert.equal(status, 0)
    assert.ok(doc.sweep !== null && "unread" in doc.sweep, JSON.stringify(doc.sweep))
    assert.match(JSON.stringify(doc.sweep), /^\{"unread":".*base branch/)
    assert.deepEqual(doc.next, [])
  })

  it("counts the terminal of a finished Worker whose worktree goes in the same Sweep", () => {
    const root = clone()
    const tree = join(scratch("linked"), "tree")
    git(root, "worktree", "add", "-q", "--detach", tree)
    const done: Listed = { address: "t4", name: "worker-9-demo", parent: "t1", status: "done", cwd: tree }
    const gh = fakeGh(noPr)
    const herdr = fakeHerdr(
      {
        hc: {
          ls: listing(done),
          "get t4": terminal("t4", { status: "done", foreground: tree, labels: { "dw-sdlc.verdict": "done" } })
        }
      },
      "t1"
    )
    const path = [herdr.env.PATH?.split(delimiter)[0], gh.env.PATH].join(delimiter)
    const run = runBin(["recap", "--json"], root, { ...gh.env, ...herdr.env, PATH: path })
    assert.notEqual(run.status, 2, run.stderr)
    const { sweep } = JSON.parse(run.stdout) as Document
    assert.deepEqual(sweep, { terminal: 1, worktree: 1 })
  })
})

describe("dw-sdlc recap, next", () => {
  it("names the push a reason names, then the Sweep", () => {
    const root = clone()
    git(root, "branch", "merged-a")
    commit(root, "--allow-empty", "-m", "one more")
    const { doc } = recap(root, noPr)
    assert.deepEqual(doc.next, [
      { by: "dev", run: "git push" },
      { by: "dev", run: "/sdlc-sweep" }
    ])
  })

  it("names a push with its upstream for a branch that has none", () => {
    const root = clone()
    git(root, "switch", "-q", "-c", "feat")
    commit(root, "--allow-empty", "-m", "change")
    const pr = recap(root, noPr).doc
    assert.deepEqual(pr.next, [{ by: "dev", run: "git push -u origin feat" }])
  })

  it("names no command for a detached HEAD: no branch to push", () => {
    const root = clone()
    git(root, "switch", "-q", "--detach")
    commit(root, "--allow-empty", "-m", "change")
    const { doc } = recap(root, noPr)
    assert.deepEqual(
      doc.close.reasons.map(({ id }) => id),
      ["no-upstream"]
    )
    assert.deepEqual(doc.next, [])
  })

  it("holds no candidate: they are under candidates", () => {
    const { doc } = recap(clone(), noPr)
    assert.ok(!doc.next.some((step) => "do" in step))
  })
})

/** What `gh pr view <n> --json url` answers for pull request `number`. */
function view(number: number): Response {
  return { stdout: JSON.stringify({ url: `https://github.com/byarcadia-app/foundation/pull/${number}` }) }
}

describe("dw-sdlc recap, --pr", () => {
  const merged: Pr = { ...GREEN, number: 41, state: "MERGED", mergedAt: "2026-11-20T10:00:00Z" }
  const failing: Pr = {
    ...GREEN,
    number: 42,
    checks: [{ kind: "run", name: "Check", state: "FAILURE", link: null, startedAt: "2026-11-20T10:00:00Z" }]
  }
  it("reads the state, when it merged and the checks of each, beside the branch's own", () => {
    const scenario: Scenario = {
      commands: { ...noPr.commands, "pr view 41 --json url": view(41), "pr view 42 --json url": view(42) },
      graphql: [served(merged), served(failing)]
    }
    const { doc } = recap(clone(), scenario, "--pr", "41", "--pr", "42")
    assert.deepEqual(doc.pullRequests, [
      {
        number: 41,
        url: "https://github.com/byarcadia-app/foundation/pull/41",
        state: "MERGED",
        mergedAt: "2026-11-20T10:00:00Z",
        checks: [{ name: "Check", bucket: "pass", required: false, link: GREEN.checks[0]?.link }]
      },
      {
        number: 42,
        url: "https://github.com/byarcadia-app/foundation/pull/42",
        state: "OPEN",
        mergedAt: null,
        checks: [{ name: "Check", bucket: "fail", required: false, link: null }]
      }
    ])
  })

  it("reads a number given twice once, and lists none when none is given", () => {
    const scenario: Scenario = {
      commands: { ...noPr.commands, "pr view 41 --json url": view(41) },
      graphql: [served(merged)]
    }
    assert.equal(recap(clone(), scenario, "--pr", "41", "--pr", "41").doc.pullRequests.length, 1)
    assert.deepEqual(recap(clone(), noPr).doc.pullRequests, [])
  })

  it("says why one could not be read and goes on with the rest", () => {
    const scenario: Scenario = {
      commands: {
        ...noPr.commands,
        "pr view 7 --json url": { exit: 1, stderr: "no pull requests found\n" },
        "pr view 41 --json url": view(41)
      },
      graphql: [served(merged)]
    }
    const { doc } = recap(clone(), scenario, "--pr", "7", "--pr", "41")
    const [first, second] = doc.pullRequests
    assert.ok(first !== undefined && "unread" in first && first.number === 7, JSON.stringify(first))
    assert.match(first.unread, /gh pr view found no pull request/)
    assert.ok(second !== undefined && "state" in second && second.state === "MERGED")
  })

  it("refuses what is no pull request number", () => {
    const run = runBin(["recap", "--pr", "abc"], clone(), fakeGh(noPr).env)
    assert.equal(run.status, 2)
    assert.match(run.stderr, /--pr: "abc" is not a pull request number/)
  })
})

describe("dw-sdlc recap, details", () => {
  it("falls back to sonnet, medium and github where no config is", () => {
    const { doc } = recap(clone(), noPr)
    assert.deepEqual(doc.details, {
      footprint: "github",
      worker: { command: "claude", model: "sonnet", effort: "medium" },
      gate: { command: null }
    })
  })

  it("reads the config: the footprint, the Worker's command, model and effort and the Gate command, no briefDir under github", () => {
    const root = clone()
    writeJson(join(root, COMMITTED_FILE), {
      worker: { command: "cswap run", model: "opus", effort: "xhigh" },
      gate: { command: "pnpm check", steps: ["true"] }
    })
    const { doc } = recap(root, noPr)
    assert.deepEqual(doc.details, {
      footprint: "github",
      worker: { command: "cswap run", model: "opus", effort: "xhigh" },
      gate: { command: "pnpm check" }
    })
  })

  it("adds briefDir under footprint local: the git common dir's briefs, the same from a linked worktree", () => {
    const root = clone()
    writeJson(join(root, LOCAL_FILE), { footprint: "local" })
    const briefDir = join(
      git(root, "rev-parse", "--path-format=absolute", "--git-common-dir").trim(),
      "dw-sdlc",
      "briefs"
    )
    assert.equal(recap(root, noPr).doc.details.briefDir, briefDir)
    const tree = join(scratch("linked"), "tree")
    git(root, "worktree", "add", "-q", "--detach", tree)
    assert.equal(recap(tree, noPr).doc.details.briefDir, briefDir)
    assert.equal(recap(tree, noPr).doc.details.footprint, "local")
  })
})

describe("dw-sdlc recap, --help", () => {
  it("states --pr, the answer and the exit codes", () => {
    const run = runBin(["recap", "--help"], clone())
    assert.equal(run.status, 0)
    assert.match(run.stdout, /^Usage: dw-sdlc recap \[--pr <n>\]\.\.\. \[--json\]/)
    for (const word of [
      "--pr <n>",
      "pullRequests",
      "sweep",
      "details",
      "candidates",
      "next",
      "Exit 0",
      "2 when it cannot run"
    ]) {
      assert.ok(run.stdout.includes(word), word)
    }
  })
})

/** The branch's own pull request, found by `gh pr view` and read once. */
function withPr(pr: Pr): Scenario {
  return {
    commands: { "pr view": { stdout: JSON.stringify({ url: `https://github.com/${pr.repo}/pull/${pr.number}` }) } },
    graphql: [served(pr)]
  }
}
