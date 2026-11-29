// What `dw-sdlc references add` does, the bin spawned on a throwaway repository with a local bare
// repository in place of the network: the entry appended in the file's layout, the table, the clone,
// the exit codes, the JSON and the plain lines.

import assert from "node:assert/strict"
import { existsSync, mkdirSync, readdirSync, readFileSync, symlinkSync } from "node:fs"
import { join, relative } from "node:path"
import { describe, it } from "node:test"
import { pathToFileURL } from "node:url"

import { commit, git, initRepo, runReferences, scratch, write, type Run } from "../references-harness.ts"

const FILE = ".ai/references.json"
const ROUTER = "references/AGENTS.md"

/** A bare repository with a README on main, and the file:// URL a Reference names it by. */
function upstream(): { dir: string; url: string } {
  const work = initRepo(scratch("work"))
  write(join(work, "README.md"), "# lib\n")
  write(join(work, "docs/guide.md"), "guide\n")
  git(work, "add", ".")
  commit(work, "-m", "first")
  const dir = join(scratch("bare"), "lib.git")
  git(work, "clone", "-q", "--bare", work, dir)
  return { dir, url: pathToFileURL(dir).href }
}

function entry(url: string, fields: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    dir: "lib",
    repository: url,
    ref: "main",
    what: 'a `lib` for tests, it says "hi"',
    when: "a test reads it",
    ...fields
  }
}

/** `references add` with `input` on stdin, from `root`. */
function add(root: string, input: unknown, ...args: string[]): Run {
  const text = typeof input === "string" ? input : JSON.stringify(input)
  return runReferences("add", args, root, {}, text)
}

function expectStatus(run: Run, want: number): void {
  assert.equal(run.status, want, `want exit ${want}, got ${run.status}\nstdout: ${run.stdout}\nstderr: ${run.stderr}`)
}

/** The JSON document of a `--json` run. */
function document(run: Run): Record<string, unknown> & { details: Record<string, unknown>; next: unknown[] } {
  const parsed: unknown = JSON.parse(run.stdout)
  assert.ok(typeof parsed === "object" && parsed !== null, run.stdout)
  return parsed as never
}

function lines(text: string): string[] {
  return text.split("\n").filter((line) => line !== "")
}

/** Every file under `root` with its text, the `.git` directory and the clones aside. */
function tree(root: string): Record<string, string> {
  const files: Record<string, string> = {}
  for (const found of readdirSync(root, { recursive: true, withFileTypes: true })) {
    const path = relative(root, join(found.parentPath, found.name))
    if (found.isFile() && path.split("/")[0] !== ".git") {
      files[path] = readFileSync(join(root, path), "utf8")
    }
  }
  return files
}

function readJson(root: string, file = FILE): { references: Record<string, unknown>[] } {
  return JSON.parse(readFileSync(join(root, file), "utf8"))
}

/** A repository the setup has not touched. */
function project(): string {
  return initRepo(scratch("project"))
}

describe("landing an entry in a repository the setup has not touched", () => {
  const source = upstream()
  const root = project()
  const run = add(root, entry(source.url), "--json")

  it("exits 0 and answers one document: the dir, a Sync that succeeded, each file and the entry", () => {
    expectStatus(run, 0)
    const answer = document(run)
    assert.equal(answer.dir, "lib")
    assert.equal(answer.synced, true)
    assert.equal("reason" in answer, false)
    assert.deepEqual(answer.details.entry, entry(source.url))
    const files = answer.details.files as { file: string; outcome: string }[]
    assert.deepEqual(
      files.map(({ file, outcome }) => [file, outcome]),
      [
        [ROUTER, "wrote"],
        ["references/CLAUDE.md", "wrote"],
        [".claude/settings.json", "wrote"],
        [".gitignore", "wrote"],
        [FILE, "wrote"]
      ]
    )
  })

  it("holds the when of every entry in details.whens", () => {
    assert.deepEqual(document(run).details.whens, ["a test reads it"])
  })

  it("writes the entry into the file, the table into the Router and the clone under references/", () => {
    assert.deepEqual(readJson(root).references, [entry(source.url)])
    assert.match(readFileSync(join(root, ROUTER), "utf8"), /\| `lib`\s+\| a test reads it\s+\|/)
    assert.ok(existsSync(join(root, "references/lib/README.md")))
  })

  it("answers next: the root row, since no root line points at the Router, then git add by name", () => {
    assert.deepEqual(document(run).next, [
      { by: "agent", do: "propose a row for the root agent instructions from details.whens; write it after a yes" },
      {
        by: "dev",
        run: "git add references/AGENTS.md references/CLAUDE.md .claude/settings.json .gitignore .ai/references.json"
      }
    ])
    assert.deepEqual(document(run).details.changed, [
      ROUTER,
      "references/CLAUDE.md",
      ".claude/settings.json",
      ".gitignore",
      FILE
    ])
  })

  it("leaves the repository in step with the setup: its check changes nothing", () => {
    const check = runReferences("setup", ["--check"], root)
    expectStatus(check, 0)
    assert.ok(
      lines(check.stdout).every((line) => line.startsWith("unchanged")),
      check.stdout
    )
  })
})

describe("the plain answer", () => {
  const source = upstream()
  const root = project()
  const run = add(root, entry(source.url))

  it("lists each file, then the Sync's line ending with the steps, each marked agent or dev", () => {
    expectStatus(run, 0)
    const out = lines(run.stdout)
    assert.equal(out[0], `wrote       ${ROUTER}`)
    assert.equal(out[4], `wrote       ${FILE} — entry lib added`)
    const short = git(join(root, "references/lib"), "rev-parse", "--short", "HEAD").trim()
    assert.equal(
      out[5],
      `references/lib  ${short}  ${source.url} main — agent: propose a row for the root agent instructions from details.whens; write it after a yes — dev: git add references/AGENTS.md references/CLAUDE.md .claude/settings.json .gitignore .ai/references.json`
    )
    assert.equal(out.length, 6)
    assert.equal(run.stderr, "")
  })
})

describe("the entry in the file's own layout", () => {
  const source = upstream()
  const other = upstream()

  it("appends as the last item, at the indentation the file's items have, and keeps the rest byte for byte", () => {
    const root = project()
    const first = JSON.stringify(entry(other.url, { dir: "other" }), null, 4)
      .split("\n")
      .join("\n        ")
    const before = `{\n    "$schema": "./x.json",\n    "version": 1,\n    "references": [\n        ${first}\n    ]\n}\n`
    write(join(root, FILE), before)
    expectStatus(add(root, entry(source.url, { only: ["docs/"], skip: ["docs/old/"] })), 0)
    const { what, when } = entry(source.url)
    const added = JSON.stringify(
      { dir: "lib", repository: source.url, ref: "main", only: ["docs/"], skip: ["docs/old/"], what, when },
      null,
      4
    )
      .split("\n")
      .join("\n        ")
    assert.equal(
      readFileSync(join(root, FILE), "utf8"),
      `{\n    "$schema": "./x.json",\n    "version": 1,\n    "references": [\n        ${first},\n        ${added}\n    ]\n}\n`
    )
  })

  it("writes the fields in the file's order, with only and skip left out when empty", () => {
    const root = project()
    expectStatus(add(root, { when: "w", what: "x", skip: [], ref: "main", repository: source.url, dir: "lib" }), 0)
    assert.deepEqual(Object.keys(readJson(root).references[0] ?? {}), ["dir", "repository", "ref", "what", "when"])
  })

  it("moves a references key out of the agentic config as the setup does, the new entry last", () => {
    const root = project()
    write(
      join(root, ".ai/agentic.config.json"),
      JSON.stringify({ version: 1, references: [entry(other.url, { dir: "other" })] })
    )
    const run = add(root, entry(source.url), "--json")
    expectStatus(run, 0)
    assert.deepEqual(
      readJson(root).references.map((reference) => reference.dir),
      ["other", "lib"]
    )
    assert.equal("references" in JSON.parse(readFileSync(join(root, ".ai/agentic.config.json"), "utf8")), false)
    assert.deepEqual(document(run).details.whens, ["a test reads it", "a test reads it"])
  })

  it("lists the whens of every entry, the file's first", () => {
    const root = project()
    expectStatus(add(root, entry(other.url, { dir: "other", when: "first" })), 0)
    const run = add(root, entry(source.url, { when: "second" }), "--json")
    expectStatus(run, 0)
    assert.deepEqual(document(run).details.whens, ["first", "second"])
    assert.deepEqual(
      readJson(root).references.map((reference) => reference.dir),
      ["other", "lib"]
    )
  })

  it("makes a second run of the setup's writes change nothing: only the entry and the table are new", () => {
    const root = project()
    expectStatus(add(root, entry(other.url, { dir: "other" })), 0)
    const run = add(root, entry(source.url), "--json")
    const files = document(run).details.files as { file: string; outcome: string }[]
    assert.deepEqual(
      files.filter(({ outcome }) => outcome === "wrote").map(({ file }) => file),
      [ROUTER, FILE]
    )
    assert.deepEqual(document(run).details.changed, [ROUTER, FILE])
  })
})

describe("a refused entry", () => {
  const source = upstream()

  /** A repository already set up, with the tree it holds. */
  function setUp(): { root: string; before: Record<string, string> } {
    const root = project()
    expectStatus(add(root, entry(source.url, { dir: "kept" })), 0)
    return { root, before: tree(root) }
  }

  const refusals: [string, unknown, RegExp][] = [
    [
      "a dir with a slash",
      entry(source.url, { dir: "a/b" }),
      /^references\[1\]\.dir: "a\/b" must be one directory name/
    ],
    [
      "a dir already in the file",
      entry(source.url, { dir: "kept" }),
      /^references\[1\]\.dir: "kept" is the dir of references\[0\] too/
    ],
    ["an unknown field", entry(source.url, { why: "x" }), /^references\[1\]: unknown field "why"/],
    [
      "a missing field",
      { dir: "x", repository: source.url, ref: "main", what: "w" },
      /^references\[1\]: missing field "when"/
    ],
    [
      "a skip outside only",
      entry(source.url, { only: ["docs/"], skip: ["src/"] }),
      /^references\[1\]\.skip\[0\]: "src\/" must lie inside/
    ],
    ["an entry that is a list", [entry(source.url)], /^references\[1\]: must be an object, not a list/],
    ["text that is not JSON", "{ nope", /^the entry is not JSON/],
    ["an empty stdin", "", /^no entry on stdin/]
  ]

  for (const [name, input, error] of refusals) {
    it(`exits 2 with the field in error and writes nothing: ${name}`, () => {
      const { root, before } = setUp()
      const run = add(root, input, "--json")
      expectStatus(run, 2)
      const answer = document(run)
      assert.match(String(answer.error), error)
      assert.deepEqual(answer.performed, [])
      assert.equal("next" in answer, false)
      assert.deepEqual(tree(root), before)
      assert.equal(existsSync(join(root, "references/kept/README.md")), true)
    })
  }

  it("writes nothing in a repository the setup has not touched, no references/ directory either", () => {
    const root = project()
    const run = add(root, entry(source.url, { dir: "a/b" }))
    expectStatus(run, 2)
    assert.match(run.stderr, /^dw-sdlc references add: references\[0\]\.dir: /)
    assert.deepEqual(tree(root), {})
    assert.equal(existsSync(join(root, "references")), false)
    assert.equal(existsSync(join(root, ".ai")), false)
  })

  it("exits 2 on a step the setup refuses, with its line in error, before any write", () => {
    const root = project()
    write(join(root, ".gitignore"), "references/\n")
    const before = tree(root)
    const run = add(root, entry(source.url), "--json")
    expectStatus(run, 2)
    assert.match(String(document(run).error), /^refused {5}\.gitignore — ignores references\/ itself/)
    assert.deepEqual(tree(root), before)
  })

  it("exits 2 on a References file the parser refuses, before any write", () => {
    const root = project()
    write(join(root, FILE), '{ "version": 1, "references": [{ "dir": "x" }] }\n')
    const before = tree(root)
    const run = add(root, entry(source.url), "--json")
    expectStatus(run, 2)
    assert.match(String(document(run).error), /\.ai\/references\.json/)
    assert.deepEqual(tree(root), before)
  })

  it("exits 2 on an argument it does not know", () => {
    const run = add(project(), entry(source.url), "--nope")
    expectStatus(run, 2)
    assert.match(run.stderr, /Usage: dw-sdlc references add/)
  })
})

describe("a Sync that fails", () => {
  const source = upstream()
  const root = project()
  const run = add(root, entry(source.url, { ref: "no-such-branch" }), "--json")

  it("exits 1 with the reason, the dir and no Sync line", () => {
    expectStatus(run, 1)
    const answer = document(run)
    assert.equal(answer.dir, "lib")
    assert.equal(answer.synced, false)
    assert.match(String(answer.reason), /no-such-branch/)
    assert.equal("sync" in answer.details, false)
    assert.match(run.stderr, /^references\/lib {2}FAILED {2}.*no-such-branch/)
  })

  it("keeps the entry and the table", () => {
    assert.equal(readJson(root).references[0]?.ref, "no-such-branch")
    assert.match(readFileSync(join(root, ROUTER), "utf8"), /\| `lib`\s+\| a test reads it\s+\|/)
  })

  it("holds no git add in next", () => {
    assert.deepEqual(document(run).next, [
      { by: "agent", do: "propose a row for the root agent instructions from details.whens; write it after a yes" }
    ])
  })

  it("prints the plain failure on stderr, ending with the steps, after the files on stdout", () => {
    const plain = add(project(), entry(source.url, { ref: "no-such-branch" }))
    expectStatus(plain, 1)
    assert.equal(lines(plain.stdout).length, 5)
    assert.match(
      plain.stderr,
      /^references\/lib {2}FAILED {2}.* — agent: propose a row for the root agent instructions from details.whens; write it after a yes\n$/
    )
  })

  it("leaves an only path the tree lacks as a failed Sync too, the entry kept", () => {
    const missing = project()
    const result = add(missing, entry(source.url, { only: ["nowhere/"] }), "--json")
    expectStatus(result, 1)
    assert.match(String(document(result).reason), /only names nowhere\/, which the tree at main lacks/)
    assert.equal(readJson(missing).references.length, 1)
  })
})

describe("the row in the root agent instructions", () => {
  const source = upstream()
  const step = {
    by: "agent",
    do: "propose a row for the root agent instructions from details.whens; write it after a yes"
  }

  function next(files: Record<string, string>): unknown[] {
    const root = project()
    for (const [path, text] of Object.entries(files)) {
      write(join(root, path), text)
    }
    const run = add(root, entry(source.url), "--json")
    expectStatus(run, 0)
    return document(run).next
  }

  it("is proposed when AGENTS.md has no line that points at the Router", () => {
    assert.deepEqual(next({ "AGENTS.md": "# rules\n\nnothing about references here\n" }).slice(0, 1), [step])
  })

  it("is dropped when a line of AGENTS.md names references/AGENTS.md", () => {
    const steps = next({ "AGENTS.md": "| how others built a skill | `references/AGENTS.md` |\n" })
    assert.deepEqual(
      steps.map((one) => (one as { by: string }).by),
      ["dev"]
    )
  })

  it("reads CLAUDE.md when there is no AGENTS.md", () => {
    const steps = next({ "CLAUDE.md": "see references/AGENTS.md for how others did it\n" })
    assert.deepEqual(
      steps.map((one) => (one as { by: string }).by),
      ["dev"]
    )
  })

  it("reads AGENTS.md alone when both exist, a symlinked CLAUDE.md the same file", () => {
    assert.deepEqual(next({ "AGENTS.md": "# rules\n", "CLAUDE.md": "references/AGENTS.md\n" }).slice(0, 1), [step])
    const root = project()
    write(join(root, "AGENTS.md"), "the Router is references/AGENTS.md\n")
    symlinkSync("AGENTS.md", join(root, "CLAUDE.md"))
    const run = add(root, entry(source.url), "--json")
    expectStatus(run, 0)
    assert.deepEqual(
      document(run).next.map((one) => (one as { by: string }).by),
      ["dev"]
    )
  })

  it("is proposed when the repository has no root agent instructions", () => {
    mkdirSync(join(project(), "docs"))
    assert.deepEqual(next({}).slice(0, 1), [step])
  })
})

describe("--help", () => {
  const run = runReferences("add", ["--help"], project())

  it("states stdin, the answer and the exit codes", () => {
    expectStatus(run, 0)
    assert.match(run.stdout, /Reads one entry on stdin/)
    assert.match(run.stdout, /quoted heredoc/)
    assert.match(run.stdout, /details\.whens/)
    assert.match(run.stdout, /git add/)
    assert.match(run.stdout, /Exit 0 landed, 1 when the Sync failed, 2 when it cannot run/)
  })
})
