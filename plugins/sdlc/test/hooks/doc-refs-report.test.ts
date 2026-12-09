// What doc-refs-report.sh says after a tool call (a PostToolUse additionalContext, exit 0) and when it
// stays silent: a mv, rm or .md edit that broke a doc reference, against an unrelated call, a green
// tree, a repository without a config, a Check the config leaves off, and a machine without jq or dw-sdlc.

import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { rmSync, symlinkSync } from "node:fs"
import { join } from "node:path"
import { describe, it } from "node:test"

import { expectExit, git, initRepo, runHook, scratch, type Verdict, write, writeJson } from "../harness.ts"

const BIN = join(import.meta.dirname, "..", "..", "bin")
const PATH_WITH_CLI = `${BIN}:${process.env.PATH ?? ""}`

/** A PATH holding jq and the system tools, and no dw-sdlc: a developer's global install must not leak in. */
function pathWithoutCli(): string {
  const dir = scratch("doc-refs-nocli")
  const jq = spawnSync("which", ["jq"], { encoding: "utf8" }).stdout.trim()
  symlinkSync(jq, join(dir, "jq"))
  return `${dir}:/usr/bin:/bin`
}

type Setting = Record<string, unknown>

/** A repository whose README links docs/b.md, which exists; `checks` is its gate.checks, none for no config. */
function makeRepo(name: string, checks?: Setting): string {
  const dir = initRepo(scratch(name))
  write(join(dir, "README.md"), "# a\n\nsee [b](docs/b.md)\n")
  write(join(dir, "docs", "b.md"), "# b\n")
  git(dir, "add", "README.md", "docs/b.md")
  if (checks !== undefined) {
    writeJson(join(dir, ".ai", "agentic.config.json"), { gate: { command: "pnpm check", checks } })
  }
  return dir
}

function bash(cwd: string, command: string): object {
  return { hook_event_name: "PostToolUse", tool_name: "Bash", cwd, tool_input: { command } }
}
function edit(tool: string, cwd: string, filePath: string): object {
  return { hook_event_name: "PostToolUse", tool_name: tool, cwd, tool_input: { file_path: filePath } }
}
function run(payload: unknown, path: string = PATH_WITH_CLI): Verdict {
  return runHook("doc-refs-report", payload, { env: { PATH: path } })
}

function contextOf(verdict: Verdict): string {
  expectExit(verdict, 0)
  const out: unknown = JSON.parse(verdict.stdout)
  assert.ok(typeof out === "object" && out !== null && "hookSpecificOutput" in out)
  const specific = out.hookSpecificOutput
  assert.ok(typeof specific === "object" && specific !== null)
  assert.ok("hookEventName" in specific && specific.hookEventName === "PostToolUse")
  assert.ok("additionalContext" in specific && typeof specific.additionalContext === "string")
  return specific.additionalContext
}
function silent(verdict: Verdict): void {
  expectExit(verdict, 0)
  assert.equal(verdict.stdout, "")
  assert.equal(verdict.stderr, "")
}

const BROKEN_LINK = 'dw-sdlc check markdown-refs: README.md:3: links to "docs/b.md", which does not exist'

/** A repository after `docs/b.md` moved away, the link in README.md still pointing at it. */
function brokenRepo(name: string, checks: Setting = { "markdown-refs": true }): string {
  const dir = makeRepo(name, checks)
  rmSync(join(dir, "docs", "b.md"))
  return dir
}

describe("a command that moves or deletes files", () => {
  const dir = brokenRepo("doc-refs-move")
  for (const command of [
    "mv docs/b.md docs/c.md",
    "git mv docs/b.md docs/c.md",
    "rm docs/b.md",
    "rm -f docs/b.md",
    "rmdir docs",
    "cd /tmp && rm -rf x; ls",
    "echo $(rm docs/b.md)"
  ]) {
    it(`reports the broken link after ${command}`, () => {
      assert.equal(contextOf(run(bash(dir, command))), BROKEN_LINK)
    })
  }
})

describe("a Bash command that moves nothing stays silent over a broken tree", () => {
  const dir = brokenRepo("doc-refs-unrelated")
  for (const command of [
    "ls -la",
    "git status",
    "docker run --rm alpine true",
    "echo remove",
    "cat farm.md",
    "pnpm test"
  ]) {
    it(command, () => {
      silent(run(bash(dir, command)))
    })
  }
})

describe("an edit", () => {
  const dir = brokenRepo("doc-refs-edit")
  for (const tool of ["Edit", "Write", "MultiEdit"]) {
    it(`of a .md file by ${tool} reports`, () => {
      assert.equal(contextOf(run(edit(tool, dir, join(dir, "README.md")))), BROKEN_LINK)
    })
  }
  it("of a relative .md path reports", () => {
    assert.equal(contextOf(run(edit("Edit", dir, "README.md"))), BROKEN_LINK)
  })
  it("of a .ts file stays silent", () => {
    silent(run(edit("Edit", dir, join(dir, "src", "a.ts"))))
  })
  it("by a tool the hook does not know stays silent", () => {
    silent(run(edit("Read", dir, join(dir, "README.md"))))
  })
})

describe("a tree with no broken reference stays silent", () => {
  const dir = makeRepo("doc-refs-green", { "markdown-refs": true })
  it("after a mv", () => {
    silent(run(bash(dir, "mv docs/x docs/y")))
  })
  it("after a .md edit", () => {
    silent(run(edit("Edit", dir, join(dir, "README.md"))))
  })
})

describe("which Checks run", () => {
  it("a Check set to false stays off", () => {
    silent(run(bash(brokenRepo("doc-refs-off", { "markdown-refs": false }), "mv docs/b.md docs/c.md")))
  })
  it("a Check the config leaves out stays off", () => {
    silent(run(bash(brokenRepo("doc-refs-unset", { "comment-budget": true }), "mv docs/b.md docs/c.md")))
  })
  it("a Check set to an options object runs", () => {
    const dir = brokenRepo("doc-refs-options", { "markdown-refs": { files: ["**/*.md"] } })
    assert.equal(contextOf(run(bash(dir, "mv docs/b.md docs/c.md"))), BROKEN_LINK)
  })
  it("agents-map runs beside markdown-refs, each line prefixed with its Check", () => {
    const dir = brokenRepo("doc-refs-both", { "markdown-refs": true, "agents-map": true })
    const lines = contextOf(run(bash(dir, "mv docs/b.md docs/c.md"))).split("\n")
    assert.deepEqual(lines, [BROKEN_LINK, "dw-sdlc check agents-map: AGENTS.md: the map does not exist"])
  })
})

describe("a long report is cut", () => {
  it("to 20 lines and a count of the rest", () => {
    const dir = makeRepo("doc-refs-many", { "markdown-refs": true })
    write(join(dir, "many.md"), Array.from({ length: 25 }, (_, i) => `[x](gone/${i}.md)`).join("\n\n"))
    git(dir, "add", "many.md")
    const lines = contextOf(run(bash(dir, "rm docs/b.md"))).split("\n")
    assert.equal(lines.length, 21)
    assert.match(lines[20] ?? "", /^dw-sdlc: 5 more; /)
  })
})

describe("a call it cannot judge stays silent and exits 0", () => {
  it("a repository without .ai/agentic.config.json", () => {
    const dir = makeRepo("doc-refs-noconfig")
    rmSync(join(dir, "docs", "b.md"))
    silent(run(bash(dir, "mv docs/b.md docs/c.md")))
  })
  it("a repository whose config turns no Check on", () => {
    silent(run(bash(brokenRepo("doc-refs-nochecks", {}), "mv docs/b.md docs/c.md")))
  })
  it("a directory that is no repository", () => {
    silent(run(bash(scratch("doc-refs-nogit"), "mv a b")))
  })
  it("a Check that cannot run, with no file to name", () => {
    const dir = scratch("doc-refs-nogit-config")
    writeJson(join(dir, ".ai", "agentic.config.json"), {
      gate: { command: "pnpm check", checks: { "markdown-refs": true } }
    })
    silent(run(bash(dir, "mv a b")))
  })
  it("a machine without dw-sdlc on PATH", () => {
    silent(run(bash(brokenRepo("doc-refs-nocli"), "mv docs/b.md docs/c.md"), pathWithoutCli()))
  })
  it("a machine without jq", () => {
    silent(run(bash(brokenRepo("doc-refs-nojq"), "mv docs/b.md docs/c.md"), scratch("doc-refs-nojq-path")))
  })
  it("a malformed payload", () => {
    silent(runHook("doc-refs-report", "not json", { env: { PATH: PATH_WITH_CLI } }))
  })
  it("an empty payload", () => {
    silent(runHook("doc-refs-report", "", { env: { PATH: PATH_WITH_CLI } }))
  })
  it("a payload with U+0001 in a field", () => {
    silent(run(bash(brokenRepo("doc-refs-ctrl"), "mv a\u0001 b")))
  })
})
