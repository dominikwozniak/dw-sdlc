// Xcode's DerivedData and the Sweep, on a fake DerivedData folder under a scratch home: the module called in
// this process, then `dw-sdlc sweep` spawned with HOME there. Never the machine's own DerivedData.

import assert from "node:assert/strict"
import { chmodSync, existsSync, mkdirSync, rmSync, symlinkSync } from "node:fs"
import { dirname, join } from "node:path"
import { describe, it } from "node:test"

import { buildLandedRepo } from "../../../../plugins/sdlc/test/landed-scenarios.ts"
import {
  buildsOf,
  deleteBuild,
  derivedDataPlan,
  derivedDataRoot,
  isWithin,
  workspaceOf
} from "../../src/sweep-derived-data.ts"
import type { Planned } from "../../src/sweep-removal.ts"
import { git, runBin, scratch, write } from "../harness.ts"

type Item = { kind: string; name: string; reason: string; command?: string | null }
type Document = { removed: Item[]; kept: Item[] }

const DERIVED = "Library/Developer/Xcode/DerivedData"

function plist(workspace: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0">
<dict>
\t<key>LastAccessedDate</key>
\t<date>2026-12-17T20:30:42Z</date>
\t<key>WorkspacePath</key>
\t<string>${workspace}</string>
</dict>
</plist>
`
}

/** A DerivedData folder `name` under `root` built from `workspace`, with a file in it. */
function build(root: string, name: string, workspace: string): string {
  const folder = join(root, name)
  write(join(folder, "info.plist"), plist(workspace))
  write(join(folder, "Build/Products/app.o"), "x".repeat(4096))
  return folder
}

/** A shared cache Xcode keeps beside the builds, with no info.plist. */
function sharedCache(root: string, name: string): string {
  const folder = join(root, name)
  write(join(folder, "cache.pcm"), "x\n")
  return folder
}

function namesOf(items: Planned[] | Item[], kind = "derived-data"): string[] {
  return items.filter((item) => item.kind === kind).map(({ name }) => name)
}

describe("the DerivedData folder of this machine", () => {
  it("is read only on macOS and only when it exists", () => {
    const home = scratch("home")
    assert.equal(derivedDataRoot("linux", home), undefined)
    assert.equal(derivedDataRoot("darwin", home), undefined)
    mkdirSync(join(home, DERIVED), { recursive: true })
    assert.equal(derivedDataRoot("darwin", home), join(home, DERIVED))
    assert.equal(derivedDataRoot("linux", home), undefined)
  })
})

describe("a build's WorkspacePath", () => {
  it("reads from an XML info.plist, its entities decoded", () => {
    const root = scratch("derived")
    const folder = build(root, "App-abc", "/repo/.claude/worktrees/a&amp;b/ios/App.xcworkspace")
    assert.equal(workspaceOf(folder), "/repo/.claude/worktrees/a&b/ios/App.xcworkspace")
  })

  it("is none when the info.plist is missing, broken or names a relative path", () => {
    const root = scratch("derived")
    assert.equal(workspaceOf(sharedCache(root, "ModuleCache.noindex")), undefined)
    write(join(root, "Broken-abc/info.plist"), "<plist><dict><key>WorkspacePath</key>")
    assert.equal(workspaceOf(join(root, "Broken-abc")), undefined)
    write(join(root, "Relative-abc/info.plist"), plist("ios/App.xcworkspace"))
    assert.equal(workspaceOf(join(root, "Relative-abc")), undefined)
  })

  it("is matched to a worktree on a path boundary", () => {
    assert.equal(isWithin("/r/.claude/worktrees/worker-1/ios/A.xcworkspace", "/r/.claude/worktrees/worker-1"), true)
    assert.equal(isWithin("/r/.claude/worktrees/worker-10/ios/A.xcworkspace", "/r/.claude/worktrees/worker-1"), false)
    assert.equal(isWithin("/r/.claude/worktrees/worker-1", "/r/.claude/worktrees/worker-1/"), true)
  })

  it("lists only folders with one, a symlink aside", () => {
    const root = scratch("derived")
    const app = build(root, "App-abc", "/repo/ios/App.xcworkspace")
    sharedCache(root, "ModuleCache.noindex")
    sharedCache(root, "SDKStatCaches.noindex")
    symlinkSync(app, join(root, "Link-abc"))
    assert.deepEqual(buildsOf(root), [{ path: app, workspace: "/repo/ios/App.xcworkspace" }])
  })
})

describe("the DerivedData a Sweep plans to delete", () => {
  it("names the builds of each worktree that goes, and the orphans under .claude/worktrees", () => {
    const root = scratch("derived")
    const main = scratch("main")
    const trees = join(main, ".claude/worktrees")
    const one = join(trees, "worker-1")
    const ten = join(trees, "worker-10")
    mkdirSync(join(ten, "ios"), { recursive: true })
    const ofOne = build(root, "One-a", join(one, "ios/App.xcworkspace"))
    const ofOneProject = build(root, "One-b", join(one, "ios/App.xcodeproj"))
    build(root, "Ten-a", join(ten, "ios/App.xcworkspace"))
    build(root, "TenGone-a", join(ten, "ios/Old.xcworkspace"))
    const orphan = build(root, "Gone-a", join(trees, "worker-gone/ios/App.xcworkspace"))
    build(root, "Main-a", join(main, "ios/App.xcworkspace"))
    build(root, "Elsewhere-a", "/nowhere/else/ios/App.xcworkspace")
    sharedCache(root, "CompilationCache.noindex")
    const { byTree, orphans } = derivedDataPlan(root, main, [one], [one, ten])
    assert.deepEqual(namesOf(byTree.get(one) ?? []).toSorted(), [ofOne, ofOneProject].toSorted())
    assert.ok(byTree.get(one)?.every(({ tree }) => tree === one))
    assert.deepEqual(namesOf(orphans), [orphan])
    assert.match(orphans[0]?.reason ?? "", /^Xcode's build data of .*worker-gone.*, \d+ MB: its workspace is gone$/)
    assert.equal(byTree.has(ten), false)
  })

  it("is nothing without a DerivedData folder", () => {
    const { byTree, orphans } = derivedDataPlan(undefined, "/repo", ["/repo/.claude/worktrees/a"], [])
    assert.equal(byTree.size, 0)
    assert.deepEqual(orphans, [])
  })
})

/** A DerivedData folder the Sweep planned to delete, judged by `workspace`. */
function judged(path: string, workspace: string): Planned {
  return { kind: "derived-data", name: path, reason: "", workspace }
}

describe("a DerivedData delete", () => {
  it("deletes the folder for good once its workspace is gone", () => {
    const root = scratch("derived")
    const workspace = "/repo/.claude/worktrees/gone/ios/App.xcworkspace"
    const folder = build(root, "App-a", workspace)
    assert.equal(deleteBuild(root, judged(folder, workspace)), undefined)
    assert.equal(existsSync(folder), false)
  })

  it("keeps a folder whose workspace is there again, or whose WorkspacePath changed or went", () => {
    const root = scratch("derived")
    const here = join(scratch("tree"), "ios/App.xcworkspace")
    mkdirSync(here, { recursive: true })
    const back = build(root, "Back-a", here)
    assert.match(deleteBuild(root, judged(back, here)) ?? "", /is there again/)
    const moved = build(root, "Moved-a", "/elsewhere/App.xcworkspace")
    assert.match(deleteBuild(root, judged(moved, "/gone/App.xcworkspace")) ?? "", /changed/)
    const unread = sharedCache(root, "Unread-a")
    assert.match(deleteBuild(root, judged(unread, "/gone/App.xcworkspace")) ?? "", /changed/)
    assert.ok([back, moved, unread].every((path) => existsSync(path)))
  })

  it("never deletes outside the DerivedData folder", () => {
    const root = scratch("derived")
    const outside = build(scratch("outside"), "App-a", "/gone/App.xcworkspace")
    assert.match(deleteBuild(root, judged(outside, "/gone/App.xcworkspace")) ?? "", /not a folder right under/)
    assert.equal(existsSync(outside), true)
  })

  it("answers why when the delete fails", () => {
    const root = scratch("derived")
    const folder = build(root, "App-a", "/gone/App.xcworkspace")
    const locked = join(folder, "Build/Products")
    chmodSync(locked, 0o555)
    try {
      // The error code varies by platform: EACCES on Linux, ENOTEMPTY on macOS.
      assert.match(deleteBuild(root, judged(folder, "/gone/App.xcworkspace")) ?? "", /^E[A-Z]+/)
      assert.equal(existsSync(folder), true)
    } finally {
      chmodSync(locked, 0o755)
    }
  })
})

/** A clone with a Landed worktree worker-1, a dirty worker-10, and a scratch home holding DerivedData. */
function setUp(): { root: string; home: string; derived: string; one: string; ten: string } {
  const dir = scratch("sweep-derived")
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
  write(join(ten, "new.txt"), "work\n")
  const home = scratch("home")
  const derived = join(home, DERIVED)
  mkdirSync(derived, { recursive: true })
  return { root, home, derived, one, ten }
}

describe(
  "a Sweep with Xcode's DerivedData",
  { skip: process.platform !== "darwin" && "DerivedData is read on macOS only" },
  () => {
    it("deletes the builds of the worktree it removes and the orphans, keeping the rest", () => {
      const { root, home, derived, one, ten } = setUp()
      const ofOne = build(derived, "One-a", join(one, "ios/App.xcworkspace"))
      const ofTen = build(derived, "Ten-a", join(ten, "ios/App.xcworkspace"))
      const orphan = build(derived, "Gone-a", join(root, ".claude/worktrees/worker-gone/ios/App.xcworkspace"))
      const ofMain = build(derived, "Main-a", join(root, "ios/App.xcworkspace"))
      const cache = sharedCache(derived, "ModuleCache.noindex")
      write(join(derived, "Broken-a/info.plist"), "not a plist")
      const dry = JSON.parse(runBin(["sweep", "--dry-run", "--json"], root, { HOME: home }).stdout) as Document
      assert.deepEqual(namesOf(dry.removed), [ofOne, orphan])
      assert.ok([ofOne, orphan].every((path) => existsSync(path)))
      const run = runBin(["sweep", "--json"], root, { HOME: home })
      const { removed } = JSON.parse(run.stdout) as Document
      const kinds = removed.map(({ kind, name }) => [kind, name])
      assert.deepEqual(kinds.slice(0, 2), [
        ["worktree", one],
        ["derived-data", ofOne]
      ])
      assert.deepEqual(namesOf(removed), [ofOne, orphan])
      assert.match(
        removed[1]?.reason ?? "",
        /^Xcode's build data of .*worker-1\/ios\/App\.xcworkspace, \d+ MB: its worktree goes$/
      )
      assert.equal(existsSync(ofOne), false)
      assert.equal(existsSync(orphan), false)
      assert.ok([ofTen, ofMain, cache, join(derived, "Broken-a")].every((path) => existsSync(path)))
      assert.equal(run.status, 1, run.stderr)
    })

    it("names a failed delete with its command and leaves the exit as it is", () => {
      const { root, home, derived, ten } = setUp()
      rmSync(join(ten, "new.txt"))
      const orphan = build(derived, "Gone-a", join(root, ".claude/worktrees/worker-gone/ios/App.xcworkspace"))
      const locked = join(orphan, "Build/Products")
      chmodSync(locked, 0o555)
      try {
        const run = runBin(["sweep"], root, { HOME: home })
        const line = run.stdout.split("\n").find((text) => text.startsWith(`kept derived-data ${orphan} — E`))
        assert.ok(line?.endsWith(`; to remove it yourself: rm -rf ${orphan}`), run.stdout)
        assert.equal(run.status, 0, run.stderr)
      } finally {
        chmodSync(locked, 0o755)
      }
    })

    it("reads no DerivedData when the home has none", () => {
      const { root, one } = setUp()
      const run = runBin(["sweep", "--json"], root, { HOME: scratch("empty-home") })
      const { removed } = JSON.parse(run.stdout) as Document
      assert.deepEqual(namesOf(removed), [])
      assert.ok(namesOf(removed, "worktree").includes(one))
    })
  }
)
