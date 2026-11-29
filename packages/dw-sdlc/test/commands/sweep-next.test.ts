// `dw-sdlc sweep` and its Next steps, spawned on throwaway clones with the fake `hc` first on PATH: one dev
// step per kept item that has a command, in item order, the plain lines that end with them, and the exit 2
// of a linked worktree. Never on this repository or the real `hc`.

import assert from "node:assert/strict"
import { mkdirSync } from "node:fs"
import { dirname, join } from "node:path"
import { describe, it } from "node:test"

import { buildLandedRepo, LANDED_SCENARIOS } from "../../../../plugins/sdlc/test/landed-scenarios.ts"
import { git, lines, runBin, scratch } from "../harness.ts"
import { fakeHerdr, type Listed, listing } from "../hc-harness.ts"

type Item = { kind: string; name: string; reason: string; command?: string | null }
type Step = { by: string; run: string }
type Document = { removed: Item[]; kept: Item[]; next: Step[] }

const SELF = "t1"

function clone(branches: string[]): string {
  const dir = scratch("sweep-next")
  const scenarios = LANDED_SCENARIOS.filter(({ branch }) => branches.includes(branch))
  return buildLandedRepo(join(dir, "clone"), join(dir, "origin.git"), scenarios)
}

function addTree(root: string, path: string, branch: string): string {
  mkdirSync(dirname(path), { recursive: true })
  git(root, "worktree", "add", "-q", "-b", branch, path, "main")
  return path
}

function documentOf(stdout: string): Document {
  return JSON.parse(stdout) as Document
}

/** The fake `hc` of a Sweep in herdr: this session's terminal in `root`, and the terminals given. */
function herdrOf(root: string, ...others: Listed[]) {
  const own: Listed = { address: SELF, name: "lead", cwd: root, status: "working" }
  const get = { stdout: JSON.stringify({ address: "t0", state: "live", labels: {} }) }
  return fakeHerdr({ hc: { "ls --json": [listing(own, ...others), listing(own, ...others)], get } }, SELF)
}

/** Another session's terminal, done in `tree`: the Sweep never stops it, and names `hc kill` for the dev. */
function otherIn(tree: string): Listed {
  return { address: "t9", name: "dev", cwd: tree, status: "done", where: "repo / dev-tab" }
}

describe("the next of a Sweep", () => {
  it("holds one dev step per kept item that has a command, in item order, and none for one without", () => {
    const root = clone(["never"])
    const tree = addTree(root, join(scratch("held"), "tree"), "topic")
    const run = runBin(["sweep", "--json"], root, herdrOf(root, otherIn(tree)).env)
    assert.equal(run.status, 1, run.stderr)
    const { kept, next } = documentOf(run.stdout)
    assert.ok(
      kept.some(({ command }) => command === null),
      "a kept item with no command"
    )
    assert.ok(kept.length > next.length)
    assert.deepEqual(
      next,
      kept.flatMap(({ command }) => (typeof command === "string" ? [{ by: "dev", run: command }] : []))
    )
    assert.deepEqual(
      next.map((step) => step.run),
      ["hc kill t9", "hc kill t9", "git branch -D never"]
    )
  })

  it("holds no step when no kept item has a command, and the plain output has no line for it", () => {
    const root = clone([])
    const json = runBin(["sweep", "--json"], root)
    assert.equal(json.status, 0, json.stderr)
    assert.deepEqual(documentOf(json.stdout).next, [])
    const plain = runBin(["sweep"], root)
    assert.ok(!lines(plain.stdout).some((line) => line.startsWith("next")), plain.stdout)
  })

  it("ends the plain output with the steps, after the note that terminals were not read", () => {
    const root = clone(["never"])
    const run = runBin(["sweep"], root)
    assert.equal(run.status, 1)
    assert.deepEqual(lines(run.stdout).slice(-2), [
      "terminals not read — outside herdr, $HC_TERMINAL_ID is not set",
      "next — dev: git branch -D never"
    ])
  })

  it("lists each step of several in the plain line, in order", () => {
    const root = clone(["never"])
    const tree = addTree(root, join(scratch("plain"), "tree"), "topic")
    const run = runBin(["sweep"], root, herdrOf(root, otherIn(tree)).env)
    assert.equal(lines(run.stdout).at(-1), "next — dev: hc kill t9 — dev: hc kill t9 — dev: git branch -D never")
  })

  it("answers the steps of a dry run as well, and removes nothing", () => {
    const root = clone(["never"])
    const run = runBin(["sweep", "--dry-run", "--json"], root)
    assert.deepEqual(documentOf(run.stdout).next, [{ by: "dev", run: "git branch -D never" }])
    assert.ok(git(root, "for-each-ref", "refs/heads").includes("refs/heads/never"))
  })
})

function linked(): { root: string; tree: string } {
  const root = clone(["merged"])
  return { root, tree: addTree(root, join(scratch("linked"), "tree"), "topic") }
}

describe("exit 2 in a linked worktree", () => {
  it("carries the remedy to run /sdlc-sweep from the main checkout, with no next, under --json", () => {
    const { root, tree } = linked()
    const herdr = herdrOf(root)
    const run = runBin(["sweep", "--json"], tree, herdr.env)
    assert.equal(run.status, 2)
    assert.deepEqual(JSON.parse(run.stdout), {
      error: `${tree} is a linked worktree`,
      remedy: "run /sdlc-sweep from the main checkout",
      performed: []
    })
    assert.deepEqual(herdr.hcCalls(), [])
  })

  it("prints the one line with the same remedy without --json, and removes nothing", () => {
    const { root, tree } = linked()
    const run = runBin(["sweep"], tree)
    assert.equal(run.status, 2)
    assert.equal(run.stdout, "")
    assert.match(run.stderr, /is a linked worktree — run \/sdlc-sweep from the main checkout/)
    assert.ok(git(root, "for-each-ref", "refs/heads").includes("refs/heads/merged"))
  })
})
