// The Skill frame's render and script: a marker block holds the sections of the source it names, in that
// order, and the script writes each block from the source. The manifest test holds this repository's
// skills to `plugins/skill-frame.md`, since a pull request of skills alone runs only test:content.

import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { describe, it } from "node:test"

import { frameSections, renderSkill } from "../../skill-frame.ts"

const SCRIPT = join(import.meta.dirname, "..", "..", "skill-frame.ts")

const SOURCE = ["# Skill frame", "", "Not copied.", "", "## one", "", "First.", "", "## two", "", "- Second.", ""].join(
  "\n"
)

function skill(...block: string[]): string {
  return ["# a skill", "", "Intro.", "", ...block, "", "## The answer", "", "Done.", ""].join("\n")
}

describe("a marker block of a skill", () => {
  const sections = frameSections(SOURCE)

  it("matches the sections it names, in the order it names them", () => {
    const text = skill(
      "<!-- skill-frame:start two,one -->",
      "",
      "- Second.",
      "",
      "First.",
      "",
      "<!-- skill-frame:end -->"
    )
    assert.deepEqual(renderSkill(text, sections), { text, problems: [], rewritten: 0 })
  })

  it("fails on a hand edit inside the block, and the render writes the source back", () => {
    const edited = skill("<!-- skill-frame:start one -->", "", "First, edited.", "", "<!-- skill-frame:end -->")
    const rendered = renderSkill(edited, sections)
    assert.deepEqual(rendered.problems, [{ line: 5, message: "the block of one differs from its sections" }])
    assert.equal(rendered.text, skill("<!-- skill-frame:start one -->", "", "First.", "", "<!-- skill-frame:end -->"))
    assert.equal(rendered.rewritten, 1)
  })

  it("fails on a stale copy once the source changes", () => {
    const text = skill("<!-- skill-frame:start one -->", "", "First.", "", "<!-- skill-frame:end -->")
    const changed = frameSections(SOURCE.replace("First.", "First, and more."))
    assert.deepEqual(renderSkill(text, changed).problems, [
      { line: 5, message: "the block of one differs from its sections" }
    ])
  })

  it("fails on a section the source lacks, and leaves the block as it is", () => {
    const text = skill("<!-- skill-frame:start one,three -->", "", "First.", "", "<!-- skill-frame:end -->")
    assert.deepEqual(renderSkill(text, sections), {
      text,
      problems: [{ line: 5, message: "the block names three, which the frame lacks" }],
      rewritten: 0
    })
  })

  it("fails on a start marker with no end, and an end marker with no start", () => {
    const open = skill("<!-- skill-frame:start one -->", "", "First.")
    assert.deepEqual(renderSkill(open, sections).problems, [
      { line: 5, message: "the block of one has no end marker before the next block or the end of the file" }
    ])
    const close = skill("First.", "", "<!-- skill-frame:end -->")
    assert.deepEqual(renderSkill(close, sections).problems, [{ line: 7, message: "an end marker closes no block" }])
  })
})

/** A throwaway root holding the test source and one skill. */
function root(skillText: string): { dir: string; skillPath: string } {
  const dir = mkdtempSync(join(tmpdir(), "skill-frame-"))
  const skillPath = join(dir, "plugins", "p", "skills", "s", "SKILL.md")
  mkdirSync(dirname(skillPath), { recursive: true })
  writeFileSync(join(dir, "plugins", "skill-frame.md"), SOURCE)
  writeFileSync(skillPath, skillText)
  return { dir, skillPath }
}

function run(dir: string) {
  return spawnSync(process.execPath, [SCRIPT, "--root", dir], { encoding: "utf8" })
}

describe("the script", () => {
  it("writes each block from the source, and a second run changes nothing", () => {
    const { dir, skillPath } = root(
      skill("<!-- skill-frame:start one -->", "", "Edited.", "", "<!-- skill-frame:end -->")
    )
    const first = run(dir)
    assert.equal(first.status, 0, first.stderr)
    assert.equal(first.stdout, "wrote 1 block in 1 file\n")
    const written = skill("<!-- skill-frame:start one -->", "", "First.", "", "<!-- skill-frame:end -->")
    assert.equal(readFileSync(skillPath, "utf8"), written)
    const second = run(dir)
    assert.equal(second.status, 0, second.stderr)
    assert.equal(second.stdout, "every block matches the frame, so nothing was written\n")
    assert.equal(readFileSync(skillPath, "utf8"), written)
  })

  it("exits 1 and writes nothing on a block it cannot write, naming the file and the line", () => {
    const text = skill("<!-- skill-frame:start three -->", "", "<!-- skill-frame:end -->")
    const { dir, skillPath } = root(text)
    const result = run(dir)
    assert.equal(result.status, 1)
    assert.equal(result.stderr, "plugins/p/skills/s/SKILL.md:5: the block names three, which the frame lacks\n")
    assert.equal(readFileSync(skillPath, "utf8"), text)
  })
})
