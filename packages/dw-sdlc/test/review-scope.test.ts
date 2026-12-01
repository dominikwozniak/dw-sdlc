// What `pr review` decides from the change alone: the head ranges of a diff, the level `auto` picks, the
// lenses a level runs, and the head the last posted review read.

import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  autoLevel,
  changedFiles,
  headRanges,
  lastReviewed,
  lensesOf,
  linesOf,
  markerOf,
  onChangedLine,
  withoutLockfiles
} from "../src/review-scope.ts"

const SHA = "e36732e33915969ef4449becafeecd2e2846d544"
const OTHER = "8ba44d6f750333be72a05ca309e37b5984e3a0b9"

const DIFF = [
  "diff --git a/src/a.ts b/src/a.ts",
  "--- a/src/a.ts",
  "+++ b/src/a.ts",
  "@@ -3,0 +4,3 @@ function a() {",
  "+one",
  "+two",
  "+three",
  "@@ -10 +13 @@",
  "-old",
  "+new",
  "@@ -20,2 +23,0 @@",
  "-gone",
  "-gone",
  "diff --git a/old.md b/old.md",
  "--- a/old.md",
  "+++ /dev/null",
  "@@ -1 +0,0 @@",
  "-deleted"
].join("\n")

function file(path: string, added: number, removed = 0) {
  return { path, added, removed, ranges: "" }
}

describe("review scope", () => {
  it("reads the head's changed lines from the hunk headers, skipping a deletion and a deleted file", () => {
    const ranges = headRanges(DIFF)
    assert.deepEqual(
      [...ranges],
      [
        [
          "src/a.ts",
          [
            [4, 6],
            [13, 13]
          ]
        ]
      ]
    )
    assert.equal(onChangedLine(ranges, "src/a.ts", 5), true)
    assert.equal(onChangedLine(ranges, "src/a.ts", 13), true)
    assert.equal(onChangedLine(ranges, "src/a.ts", 7), false)
    assert.equal(onChangedLine(ranges, "old.md", 1), false)
  })

  it("lists each changed file with its lines and ranges, a binary file at zero", () => {
    const files = changedFiles("3\t1\tsrc/a.ts\n-\t-\tlogo.png\n", headRanges(DIFF))
    assert.deepEqual(files, [
      { path: "src/a.ts", added: 3, removed: 1, ranges: "4-6,13" },
      { path: "logo.png", added: 0, removed: 0, ranges: "" }
    ])
  })

  it("counts the lines a level is judged on without the lockfiles", () => {
    assert.equal(linesOf([file("src/a.ts", 40, 10), file("pnpm-lock.yaml", 900), file("app/Gemfile.lock", 80)]), 50)
  })

  it("picks light up to 100 lines and standard past them", () => {
    assert.deepEqual(autoLevel([file("src/a.ts", 60, 40)]), { level: "light", reason: "auto: 100 lines" })
    assert.deepEqual(autoLevel([file("src/a.ts", 60, 41)]), {
      level: "standard",
      reason: "auto: 101 lines, past 100"
    })
  })

  it("picks standard for a small change to a workflow, a hook, a schema or a migration", () => {
    for (const [path, what] of [
      [".github/workflows/ci.yaml", "a workflow"],
      ["plugins/sdlc/hooks/lib.sh", "a hook"],
      ["config/agentic.config.schema.json", "a schema"],
      ["db/migrate/20261130_add.rb", "a migration"]
    ] as const) {
      assert.deepEqual(autoLevel([file(path, 1)]), {
        level: "standard",
        reason: `auto: 1 lines, touches ${what} (${path})`
      })
    }
  })

  it("runs the lenses of each level, the config's reviewer from standard up and a named one at every level", () => {
    assert.deepEqual(lensesOf("light", null), ["light"])
    assert.deepEqual(lensesOf("light", "config"), ["light"])
    assert.deepEqual(lensesOf("light", "named"), ["light", "reviewer"])
    assert.deepEqual(lensesOf("standard", null), ["correctness", "canon"])
    assert.deepEqual(lensesOf("standard", "config"), ["correctness", "canon", "reviewer"])
    assert.deepEqual(lensesOf("deep", "config"), ["correctness", "canon", "reviewer", "second-pass"])
  })

  it("leaves the lockfiles out of the files a lens reads, by the list the level count uses", () => {
    const files = [file("src/a.ts", 4), file("pnpm-lock.yaml", 900), file("app/Gemfile.lock", 80)]
    assert.deepEqual(
      withoutLockfiles(files).map(({ path }) => path),
      ["src/a.ts"]
    )
  })

  it("finds the last posted review and the head it read, past reviews without the marker", () => {
    assert.equal(lastReviewed([]), null)
    assert.equal(lastReviewed(["LGTM", ""]), null)
    const two = `two\n${markerOf(SHA)}`
    assert.deepEqual(lastReviewed([`one\n${markerOf(OTHER)}`, two, "a person's comment"]), { sha: SHA, body: two })
  })
})
