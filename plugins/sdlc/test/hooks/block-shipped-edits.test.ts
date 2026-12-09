// What block-shipped-edits.sh refuses (exit 2) and lets through (exit 0): a file that a
// guardrails.immutablePaths glob names and that exists on origin's default branch is refused for the
// four edit tools; a new file, an unshipped one, a file no glob names and a repository with no origin ref pass.

import assert from "node:assert/strict"
import { mkdirSync, symlinkSync } from "node:fs"
import { join } from "node:path"
import { describe, it } from "node:test"

import { commit, expectExit, filePayload, git, initRepo, runHook, scratch, write, writeJson } from "../harness.ts"

const TMP = scratch("shipped")
const GLOBS = ["db/migrate/*", "**/schema.rb"]

/**
 * A repository whose origin holds db/migrate/001_init.rb, db/schema.rb and app/model.rb on main, and
 * whose working tree adds db/migrate/002_new.rb, committed ahead of origin and never pushed. `config` is
 * the committed layer, `immutablePaths` its guardrail unless the test names another.
 */
function makeRepo(name: string, options: { config?: object | null; remote?: boolean } = {}): string {
  const upstream = join(TMP, `${name}-origin.git`)
  mkdirSync(upstream, { recursive: true })
  git(upstream, "init", "-q", "--bare", "-b", "main")
  const dir = initRepo(join(TMP, name), { branch: "main", remote: upstream })
  write(join(dir, "db", "migrate", "001_init.rb"), "create\n")
  write(join(dir, "db", "schema.rb"), "schema\n")
  write(join(dir, "app", "model.rb"), "model\n")
  const config = options.config === undefined ? { guardrails: { immutablePaths: GLOBS } } : options.config
  if (config !== null) {
    writeJson(join(dir, ".ai", "agentic.config.json"), config)
  }
  git(dir, "add", "-A")
  commit(dir, "-m", "init")
  if (options.remote !== false) {
    git(dir, "push", "-q", "origin", "main")
    git(dir, "remote", "set-head", "origin", "main")
  }
  write(join(dir, "db", "migrate", "002_new.rb"), "new\n")
  git(dir, "add", "db/migrate/002_new.rb")
  commit(dir, "-m", "add migration")
  return dir
}

const REPO = makeRepo("repo")
const NO_ORIGIN_REF = makeRepo("no-origin-ref", { remote: false })
const NO_CONFIG = makeRepo("no-config", { config: null })

function run(tool: string, repo: string, path: string, cwd: string = repo) {
  return runHook("block-shipped-edits", filePayload(tool, path, cwd))
}

describe("a shipped file that a glob names", () => {
  for (const tool of ["Edit", "Write", "MultiEdit", "NotebookEdit"]) {
    it(`${tool} is refused`, () => {
      const verdict = run(tool, REPO, join(REPO, "db", "migrate", "001_init.rb"))
      expectExit(verdict, 2)
      assert.match(verdict.stderr, /db\/migrate\/001_init\.rb/)
      assert.match(verdict.stderr, /has shipped/)
      assert.match(verdict.stderr, /origin\/main/)
      assert.match(verdict.stderr, /add a new file instead/)
    })
  }

  it("is refused at any depth by a `**/` glob", () => {
    expectExit(run("Edit", REPO, join(REPO, "db", "schema.rb")), 2)
  })

  it("is refused by a relative path, read from the payload's cwd", () => {
    expectExit(run("Edit", REPO, "db/migrate/001_init.rb"), 2)
  })

  it("is refused by a path with `..` and `.` segments", () => {
    expectExit(run("Edit", REPO, join(REPO, "app", "..", "db", ".", "migrate", "001_init.rb")), 2)
  })

  it("is refused from a subdirectory cwd", () => {
    expectExit(run("Edit", REPO, "../db/migrate/001_init.rb", join(REPO, "app")), 2)
  })

  it("is refused through a symlink to the repository", () => {
    const link = join(TMP, "repo-link")
    symlinkSync(REPO, link)
    expectExit(run("Edit", REPO, join(link, "db", "migrate", "001_init.rb")), 2)
  })

  it("is refused from a linked worktree of the repository", () => {
    const worktree = join(TMP, "repo-wt")
    git(REPO, "worktree", "add", "-q", worktree, "-b", "wt")
    expectExit(run("Edit", worktree, join(worktree, "db", "migrate", "001_init.rb")), 2)
  })
})

describe("what stays editable", () => {
  it("a new file that a glob names, committed but not on origin", () => {
    expectExit(run("Edit", REPO, join(REPO, "db", "migrate", "002_new.rb")), 0)
  })

  it("a file that a glob names, not yet in git", () => {
    write(join(REPO, "db", "migrate", "003_untracked.rb"), "x\n")
    expectExit(run("Write", REPO, join(REPO, "db", "migrate", "003_untracked.rb")), 0)
  })

  it("a Write that creates a folder and the file in it", () => {
    expectExit(run("Write", REPO, join(REPO, "db", "migrate", "deeper", "004.rb")), 0)
  })

  it("a shipped file no glob names", () => {
    expectExit(run("Edit", REPO, join(REPO, "app", "model.rb")), 0)
  })

  it("a shipped file under a glob's folder at another depth", () => {
    expectExit(run("Edit", REPO, join(REPO, "app", "db", "migrate", "001_init.rb")), 0)
  })

  it("a path outside every repository", () => {
    expectExit(run("Write", REPO, join(scratch("outside"), "db", "migrate", "001_init.rb")), 0)
  })

  it("an empty path", () => {
    expectExit(run("Edit", REPO, ""), 0)
  })
})

describe("a tool that only reads is never refused", () => {
  for (const tool of ["Read", "Grep", "Glob", "Bash"]) {
    it(`${tool} passes on a shipped file`, () => {
      expectExit(run(tool, REPO, join(REPO, "db", "migrate", "001_init.rb")), 0)
    })
  }
})

describe("what leaves the guard silent", () => {
  it("no origin/HEAD, so nothing is known to have shipped", () => {
    expectExit(run("Edit", NO_ORIGIN_REF, join(NO_ORIGIN_REF, "db", "migrate", "001_init.rb")), 0)
  })

  it("no immutablePaths, the default", () => {
    expectExit(run("Edit", NO_CONFIG, join(NO_CONFIG, "db", "migrate", "001_init.rb")), 0)
  })

  it("a layer with an empty list", () => {
    const dir = makeRepo("empty-list", { config: { guardrails: { immutablePaths: [] } } })
    expectExit(run("Edit", dir, join(dir, "db", "migrate", "001_init.rb")), 0)
  })
})

describe("the base branch", () => {
  it("is baseBranch of the config, not the HEAD origin names", () => {
    const dir = makeRepo("base", { config: { baseBranch: "release", guardrails: { immutablePaths: GLOBS } } })
    // origin has no release branch: nothing shipped there.
    expectExit(run("Edit", dir, join(dir, "db", "migrate", "001_init.rb")), 0)
    git(dir, "push", "-q", "origin", "main:release")
    git(dir, "fetch", "-q", "origin")
    expectExit(run("Edit", dir, join(dir, "db", "migrate", "001_init.rb")), 2)
  })
})

describe("the config layers", () => {
  it("a local layer may add a glob", () => {
    const dir = makeRepo("local-add")
    writeJson(join(dir, ".ai", "agentic.config.local.json"), { guardrails: { immutablePaths: [...GLOBS, "app/*"] } })
    expectExit(run("Edit", dir, join(dir, "app", "model.rb")), 2)
  })

  it("a local layer that drops a glob is dropped whole: the committed globs stay", () => {
    const dir = makeRepo("local-drop")
    writeJson(join(dir, ".ai", "agentic.config.local.json"), { guardrails: { immutablePaths: ["app/*"] } })
    expectExit(run("Edit", dir, join(dir, "db", "migrate", "001_init.rb")), 2)
    expectExit(run("Edit", dir, join(dir, "app", "model.rb")), 0)
  })

  it("an invalid layer keeps the globs the valid layer names", () => {
    const dir = makeRepo("invalid-local")
    writeJson(join(dir, ".ai", "agentic.config.local.json"), { version: 2 })
    expectExit(run("Edit", dir, join(dir, "db", "migrate", "001_init.rb")), 2)
  })
})
