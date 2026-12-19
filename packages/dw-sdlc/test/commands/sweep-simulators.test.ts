// A Worker's iOS simulators and the Sweep, with a fake `xcrun` on PATH and a scratch home: the module called in
// this process, then `dw-sdlc sweep` spawned. Never the machine's own simulators.

import assert from "node:assert/strict"
import { chmodSync, existsSync, mkdirSync, readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { describe, it } from "node:test"

import { buildLandedRepo } from "../../../../plugins/sdlc/test/landed-scenarios.ts"
import type { Planned } from "../../src/sweep-removal.ts"
import {
  deleteSimulatorCommand,
  registeredIn,
  SIMULATOR_FILE,
  simulatorPlan,
  simulatorsOf
} from "../../src/sweep-simulators.ts"
import { git, runBin, scratch, write } from "../harness.ts"

type Item = { kind: string; name: string; reason: string; command?: string | null }
type Document = { removed: Item[]; kept: Item[] }

const ONE = "11111111-1111-4111-8111-111111111111"
const ONE_DUO = "22222222-2222-4222-8222-222222222222"
const TEN = "33333333-3333-4333-8333-333333333333"
const GONE = "44444444-4444-4444-8444-444444444444"

/** Lists `udids` in the SIMULATOR_FILE of the worktree at `tree`, as a Worker appends them. */
function register(tree: string, ...udids: string[]): void {
  const path = git(tree, "rev-parse", "--path-format=absolute", "--git-path", SIMULATOR_FILE).trim()
  write(path, `${udids.join("\n")}\n`)
}

/** A clone with worktrees worker-1 and worker-10 under .claude/worktrees. */
function clone(): { root: string; one: string; ten: string } {
  const dir = scratch("sweep-sims")
  const root = buildLandedRepo(join(dir, "clone"), join(dir, "origin.git"), [])
  const one = join(root, ".claude/worktrees/worker-1")
  const ten = join(root, ".claude/worktrees/worker-10")
  for (const [path, branch] of [
    [one, "worker-1"],
    [ten, "worker-10"]
  ] as const) {
    mkdirSync(dirname(path), { recursive: true })
    git(root, "worktree", "add", "-q", "-b", branch, path, "main")
  }
  return { root, one, ten }
}

function namesOf(items: Planned[] | Item[], kind = "simulator"): string[] {
  return items.filter((item) => item.kind === kind).map(({ name }) => name)
}

describe("the simulators of this machine", () => {
  it("are read only on macOS", () => {
    assert.equal(simulatorsOf("linux"), undefined)
  })
})

describe("the simulators a worktree lists", () => {
  it("read from its own git directory, a udid a line, duplicates and other lines dropped", () => {
    const { root, one, ten } = clone()
    register(one, ONE, "", "not a udid", ONE_DUO.toLowerCase(), ONE)
    assert.deepEqual(registeredIn(one), [ONE, ONE_DUO.toLowerCase()])
    assert.deepEqual(registeredIn(ten), [])
    assert.equal(git(one, "status", "--porcelain", "--ignored"), "")
    assert.deepEqual(registeredIn(root), [])
  })

  it("are none for a folder git cannot read", () => {
    assert.deepEqual(registeredIn(scratch("not-a-repo")), [])
  })
})

describe("the simulators a Sweep plans to delete", () => {
  it("names each one a going worktree lists and xcrun still lists, never another worktree's", () => {
    const { one, ten } = clone()
    register(one, ONE, ONE_DUO.toLowerCase(), GONE)
    register(ten, TEN)
    const home = scratch("home")
    write(join(home, "Library/Developer/CoreSimulator/Devices", ONE, "data/file"), "x".repeat(4096))
    const listed = [
      { udid: ONE, name: "worker-1" },
      { udid: ONE_DUO, name: "worker-1-duo" },
      { udid: TEN, name: "worker-10" }
    ]
    const byTree = simulatorPlan(listed, [one], home)
    assert.deepEqual(namesOf(byTree.get(one) ?? []), [ONE, ONE_DUO])
    assert.ok(byTree.get(one)?.every(({ tree }) => tree === one))
    assert.match(
      byTree.get(one)?.[0]?.reason ?? "",
      /^the iOS simulator worker-1 of .*worker-1, \d+ MB: its worktree goes$/
    )
    assert.match(
      byTree.get(one)?.[1]?.reason ?? "",
      /^the iOS simulator worker-1-duo of .*worker-1: its worktree goes$/
    )
    assert.equal(byTree.has(ten), false)
  })

  it("is nothing when xcrun answers no list", () => {
    const { one } = clone()
    register(one, ONE)
    assert.equal(simulatorPlan(undefined, [one]).size, 0)
  })

  it("hands the dev the delete by udid", () => {
    assert.equal(deleteSimulatorCommand(ONE), `xcrun simctl delete ${ONE}`)
  })
})

/** A fake `xcrun` in a folder of its own: it lists `udids` and logs each call; a delete of a udid in `failing` fails. */
function fakeXcrun(udids: Record<string, string>, failing: string[] = []): { bin: string; log: string } {
  const bin = scratch("bin")
  const log = join(bin, "xcrun.log")
  const devices = Object.entries(udids).map(([udid, name]) => ({ udid, name, state: "Booted" }))
  write(
    join(bin, "devices.json"),
    JSON.stringify({ devices: { "com.apple.CoreSimulator.SimRuntime.iOS-27-2": devices } })
  )
  const fail = failing.map((udid) => `[ "$3" = ${udid} ] && { echo "Unable to delete: device is busy" >&2; exit 1; }`)
  write(
    join(bin, "xcrun"),
    [
      "#!/bin/sh",
      `echo "$*" >> '${log}'`,
      'case "$2" in',
      `  list) cat '${join(bin, "devices.json")}' ;;`,
      "  shutdown) exit 0 ;;",
      `  delete) ${fail.join("; ")}${fail.length > 0 ? "; " : ""}exit 0 ;;`,
      "  *) exit 64 ;;",
      "esac",
      ""
    ].join("\n")
  )
  chmodSync(join(bin, "xcrun"), 0o755)
  return { bin, log }
}

function calls(log: string): string[] {
  return existsSync(log) ? readFileSync(log, "utf8").split("\n").filter(Boolean) : []
}

describe(
  "a Sweep with a Worker's simulators",
  { skip: process.platform !== "darwin" && "simulators are read on macOS only" },
  () => {
    it("deletes the simulators of the worktree it removes, after it, and keeps a kept worktree's", () => {
      const { root, one, ten } = clone()
      write(join(ten, "new.txt"), "work\n")
      register(one, ONE, ONE_DUO)
      register(ten, TEN)
      const { bin, log } = fakeXcrun({ [ONE]: "worker-1", [ONE_DUO]: "worker-1-duo", [TEN]: "worker-10" })
      const env = { HOME: scratch("home"), PATH: `${bin}:${process.env.PATH ?? ""}` }
      const dry = JSON.parse(runBin(["sweep", "--dry-run", "--json"], root, env).stdout) as Document
      assert.deepEqual(namesOf(dry.removed), [ONE, ONE_DUO])
      assert.ok(calls(log).every((line) => line.startsWith("simctl list")))
      const run = runBin(["sweep", "--json"], root, env)
      const { removed } = JSON.parse(run.stdout) as Document
      assert.deepEqual(
        removed.slice(0, 3).map(({ kind, name }) => [kind, name]),
        [
          ["worktree", one],
          ["simulator", ONE],
          ["simulator", ONE_DUO]
        ]
      )
      const changes = calls(log).filter((line) => !line.startsWith("simctl list"))
      assert.deepEqual(changes, [
        `simctl shutdown ${ONE}`,
        `simctl delete ${ONE}`,
        `simctl shutdown ${ONE_DUO}`,
        `simctl delete ${ONE_DUO}`
      ])
      assert.equal(run.status, 1, run.stderr)
    })

    it("names a failed delete with its command and leaves the exit as it is", () => {
      const { root, one, ten } = clone()
      register(one, ONE)
      register(ten, TEN)
      const { bin } = fakeXcrun({ [ONE]: "worker-1", [TEN]: "worker-10" }, [ONE])
      const run = runBin(["sweep"], root, { HOME: scratch("home"), PATH: `${bin}:${process.env.PATH ?? ""}` })
      const line = run.stdout.split("\n").find((text) => text.startsWith(`kept simulator ${ONE} — `))
      assert.equal(
        line,
        `kept simulator ${ONE} — Unable to delete: device is busy; to remove it yourself: xcrun simctl delete ${ONE}`
      )
      assert.ok(run.stdout.includes(`deleted simulator ${TEN}`), run.stdout)
      assert.equal(run.status, 0, run.stderr)
    })

    it("deletes no simulator when xcrun cannot answer", () => {
      const { root, one } = clone()
      register(one, ONE)
      const bin = scratch("bin")
      write(join(bin, "xcrun"), "#!/bin/sh\nexit 1\n")
      chmodSync(join(bin, "xcrun"), 0o755)
      const run = runBin(["sweep", "--json"], root, { HOME: scratch("home"), PATH: `${bin}:${process.env.PATH ?? ""}` })
      const { removed } = JSON.parse(run.stdout) as Document
      assert.deepEqual(namesOf(removed), [])
      assert.ok(namesOf(removed, "worktree").includes(one))
    })
  }
)
