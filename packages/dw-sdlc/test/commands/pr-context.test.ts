// `dw-sdlc pr context` spawned on a throwaway repository with a remote and the fake `gh` first on PATH: each field
// of the answer, one template, several and none, an open pull request and none, the branch rename, the `git fetch`
// and the `gh` calls the command makes, the exit codes, the JSON and the plain lines.

import assert from "node:assert/strict"
import { join } from "node:path"
import { describe, it } from "node:test"

import { COMMITTED_FILE, LOCAL_FILE } from "../../src/agentic-config.ts"
import { commit, git, repo, type Run, runBin, scratch, write } from "../harness.ts"
import { type Response, fakeGh } from "../pr-harness.ts"

const CATALOGUE = ".ai/primitives.json"
const START = "<!-- primitives:start -->"
const TEMPLATE = "## What\n\n## Why\n"
const OPEN: Response = {
  stdout: JSON.stringify([{ number: 7, url: "https://github.com/o/r/pull/7", title: "feat: old", isDraft: true }])
}
const NONE: Response = { stdout: "[]" }
const MAIN: Response = { stdout: JSON.stringify({ defaultBranchRef: { name: "main" } }) }

type Files = Record<string, string | object>

/** A checkout on `branch` one commit past `origin/main`, whose origin is a bare repository holding `files` on main. */
function checkout(files: Files, branch = "feat/example"): { root: string; bare: string } {
  const root = repo({ files })
  git(root, "symbolic-ref", "HEAD", "refs/heads/main")
  git(root, "add", "-A")
  commit(root, "--allow-empty", "-m", "base")
  const bare = join(scratch("bare"), "origin.git")
  git(root, "clone", "-q", "--bare", root, bare)
  git(root, "remote", "add", "origin", bare)
  git(root, "fetch", "-q", "origin")
  git(root, "branch", "-q", "--set-upstream-to=origin/main", "main")
  git(root, "switch", "-q", "-c", branch, "--track", "origin/main")
  write(join(root, "change.txt"), "change\n")
  git(root, "add", "change.txt")
  commit(root, "-m", "change")
  return { root, bare }
}

type Called = Run & { calls: string[]; json: Record<string, any> | undefined }

/** `pr context` in `root`, gh answering `repo view` with `base` and `pr list` with `list`. */
function context(root: string, args: string[] = ["--json"], list: Response = NONE, base: Response = MAIN): Called {
  const gh = fakeGh({ commands: { "repo view": base, "pr list": list } })
  const ran = runBin(["pr", "context", ...args], root, gh.env)
  const calls = gh.calls().map((call) => call.join(" "))
  return { ...ran, calls, json: args.includes("--json") ? parse(ran.stdout) : undefined }
}

function parse(stdout: string): Record<string, any> | undefined {
  try {
    return JSON.parse(stdout)
  } catch {
    return undefined
  }
}

function ok(run: Called): Record<string, any> {
  assert.equal(run.status, 0, `exit ${run.status}\nstdout: ${run.stdout}\nstderr: ${run.stderr}`)
  assert.ok(run.json, run.stdout)
  return run.json
}

const LOCAL = { [COMMITTED_FILE]: { footprint: "local" } }
const NEXT = [
  { by: "agent", do: "write the title from details.commit: the subject the commit convention asks for" },
  {
    by: "agent",
    do: "write the body to a file outside the repository: fill details.templates, or the fixed shape when there is none, with details.primitives.block in it"
  },
  { by: "agent", run: "dw-sdlc pr open --title <title> --body-file <file> [--draft] [--branch <new>] --json" }
]

describe("dw-sdlc pr context", () => {
  it("reads the convention, the pattern, the footprint, the base and the branch, and ends with the three steps", () => {
    const { root } = checkout({
      [COMMITTED_FILE]: { commit: { convention: "ticket-key", pattern: "^\\[[A-Z]+-[0-9]+\\] .+" } }
    })
    const run = context(root)
    const { details, next } = ok(run)
    assert.deepEqual(details.commit, { convention: "ticket-key", pattern: "^\\[[A-Z]+-[0-9]+\\] .+" })
    assert.equal(details.footprint, "github")
    assert.equal(details.base, "main")
    assert.deepEqual(details.branch, { name: "feat/example", upstream: "origin/main" })
    assert.deepEqual(next, NEXT)
    assert.deepEqual(run.calls, [
      "repo view --json defaultBranchRef",
      "pr list --head feat/example --state open --json number,url,title,isDraft"
    ])
  })

  it("gives the pattern of the preset when the config sets a convention alone", () => {
    const { details } = ok(context(checkout({ [COMMITTED_FILE]: { commit: { convention: "conventional" } } }).root))
    assert.equal(details.commit.convention, "conventional")
    assert.match(details.commit.pattern, /feat/)
  })

  it("answers null for a convention and a pattern the repository does not set", () => {
    const { details } = ok(context(checkout({}).root))
    assert.deepEqual(details.commit, { convention: null, pattern: null })
  })

  it("runs the git fetch itself, so the base is the remote's own", () => {
    const { root, bare } = checkout({})
    const other = scratch("other")
    git(other, "clone", "-q", bare, "work")
    const work = join(other, "work")
    write(join(work, "later.txt"), "later\n")
    git(work, "add", "later.txt")
    commit(work, "-m", "later")
    git(work, "push", "-q", "origin", "main")
    const pushed = git(work, "rev-parse", "HEAD").trim()
    assert.notEqual(git(root, "rev-parse", "origin/main").trim(), pushed)
    ok(context(root))
    assert.equal(git(root, "rev-parse", "origin/main").trim(), pushed)
  })

  describe("the templates", () => {
    it("finds none", () => {
      assert.deepEqual(ok(context(checkout({}).root)).details.templates, [])
    })

    it("finds one, of any case, with its text", () => {
      const { root } = checkout({ ".github/Pull_Request_Template.md": TEMPLATE })
      assert.deepEqual(ok(context(root)).details.templates, [
        { path: ".github/Pull_Request_Template.md", text: TEMPLATE }
      ])
    })

    it("finds several in a folder, and one in docs/", () => {
      const { root } = checkout({
        ".github/PULL_REQUEST_TEMPLATE/fix.md": "fix\n",
        ".github/PULL_REQUEST_TEMPLATE/feature.md": "feature\n",
        ".github/PULL_REQUEST_TEMPLATE/notes.txt": "not a template\n",
        "docs/pull_request_template.md": "docs\n"
      })
      assert.deepEqual(ok(context(root)).details.templates, [
        { path: ".github/PULL_REQUEST_TEMPLATE/feature.md", text: "feature\n" },
        { path: ".github/PULL_REQUEST_TEMPLATE/fix.md", text: "fix\n" },
        { path: "docs/pull_request_template.md", text: "docs\n" }
      ])
    })
  })

  describe("the open pull request", () => {
    it("is null without one", () => {
      assert.equal(ok(context(checkout({}).root)).details.pullRequest, null)
    })

    it("names the one the branch has", () => {
      const { details } = ok(context(checkout({}).root, ["--json"], OPEN))
      assert.deepEqual(details.pullRequest, {
        number: 7,
        url: "https://github.com/o/r/pull/7",
        title: "feat: old",
        draft: true
      })
    })
  })

  describe("the base", () => {
    it("is the branch gh names as the default", () => {
      assert.equal(ok(context(checkout({}).root)).details.base, "main")
    })

    it("is baseBranch of the config when it names one, and gh is not asked", () => {
      const { root } = checkout({ [COMMITTED_FILE]: { baseBranch: "develop" } })
      git(root, "push", "-q", "origin", "main:develop")
      const run = context(root)
      assert.equal(ok(run).details.base, "develop")
      assert.equal(run.calls.filter((call) => call.startsWith("repo view")).length, 0)
    })
  })

  describe("the Primitives block", () => {
    const primitive = {
      id: "tools.demo",
      name: "Demo",
      group: "tools",
      summary: "Does it.",
      code: ["src/demo.ts"],
      docs: ["docs/demo.md"]
    }
    const catalogue = { version: 1, groups: [{ id: "tools", name: "Tools" }], primitives: [primitive] }

    it("is null where the repository has no catalogue", () => {
      assert.deepEqual(ok(context(checkout({}).root)).details.primitives, { block: null })
    })

    it("is the block of the change since the base, fetched from origin", () => {
      const { root } = checkout({ [CATALOGUE]: catalogue, "src/demo.ts": "export {}\n", "docs/demo.md": "# demo\n" })
      write(join(root, "src/demo.ts"), "export const a = 1\n")
      git(root, "add", "src/demo.ts")
      commit(root, "-m", "extend")
      const { block } = ok(context(root)).details.primitives
      assert.ok(block.startsWith(START), block)
      assert.match(block, /tools\.demo/)
      assert.match(block, /extends/)
    })

    it("is left out with its reason, and the run goes on, when the catalogue is invalid", () => {
      const { root } = checkout({ [CATALOGUE]: "{ not json" })
      const { details } = ok(context(root))
      assert.equal(details.primitives.block, null)
      assert.match(details.primitives.reason, /primitives\.json/)
    })
  })

  describe("details.branch.rename", () => {
    const WORKER = "worktree-worker-581-pr-context"

    it("is the slug of the Worker's name under footprint local on a worktree branch with no upstream", () => {
      const { root } = checkout(LOCAL, WORKER)
      git(root, "branch", "--unset-upstream")
      assert.deepEqual(ok(context(root)).details.branch, { name: WORKER, upstream: null, rename: "pr-context" })
    })

    it("is the slug of a Worker's name with no issue", () => {
      const { root } = checkout(LOCAL, "worktree-worker-export-csv")
      git(root, "branch", "--unset-upstream")
      assert.equal(ok(context(root)).details.branch.rename, "export-csv")
    })

    it("is offered while the upstream is another branch, as one cut from origin/main has", () => {
      const { root } = checkout(LOCAL, WORKER)
      assert.deepEqual(ok(context(root)).details.branch, {
        name: WORKER,
        upstream: "origin/main",
        rename: "pr-context"
      })
    })

    it("is absent once the upstream is origin/<branch>", () => {
      const { root } = checkout(LOCAL, WORKER)
      git(root, "push", "-q", "-u", "origin", WORKER)
      assert.deepEqual(ok(context(root)).details.branch, { name: WORKER, upstream: `origin/${WORKER}` })
    })

    it("is absent under footprint github", () => {
      const { root } = checkout({}, WORKER)
      git(root, "branch", "--unset-upstream")
      assert.deepEqual(ok(context(root)).details.branch, { name: WORKER, upstream: null })
    })

    it("is absent on a branch that is no worktree branch", () => {
      const { root } = checkout(LOCAL, "feat/example")
      git(root, "branch", "--unset-upstream")
      assert.deepEqual(ok(context(root)).details.branch, { name: "feat/example", upstream: null })
    })

    it("follows the local layer of the config", () => {
      const { root } = checkout({ [LOCAL_FILE]: { footprint: "local" } }, WORKER)
      git(root, "branch", "--unset-upstream")
      assert.equal(ok(context(root)).details.branch.rename, "pr-context")
    })
  })

  describe("the plain answer", () => {
    it("tells the branch, the base, the convention, the footprint, the templates and the pull request, ending with the steps", () => {
      const { root } = checkout({
        [COMMITTED_FILE]: { commit: { convention: "conventional", pattern: "^feat: .+" } },
        ".github/pull_request_template.md": TEMPLATE
      })
      const run = context(root, [], OPEN)
      assert.equal(run.status, 0, run.stderr)
      const lines = run.stdout.split("\n").filter(Boolean)
      assert.deepEqual(lines.slice(0, 6), [
        "branch feat/example, upstream origin/main, base main",
        "convention conventional, pattern ^feat: .+",
        "footprint github",
        "templates .github/pull_request_template.md",
        "primitives none",
        `open pull request #7 https://github.com/o/r/pull/7 (draft)${NEXT.map((step) => ` — ${step.by}: ${"run" in step ? step.run : step.do}`).join("")}`
      ])
      assert.equal(lines.length, 6)
    })

    it("names the rename and the missing pull request", () => {
      const { root } = checkout(LOCAL, "worktree-worker-581-pr-context")
      git(root, "branch", "--unset-upstream")
      const lines = context(root, []).stdout.split("\n").filter(Boolean)
      assert.ok(lines.includes("rename worktree-worker-581-pr-context to pr-context"), lines.join("\n"))
      assert.ok(lines.at(-1)?.startsWith("no open pull request — agent: "), lines.at(-1))
    })
  })

  describe("when it cannot run", () => {
    it("stops on a detached HEAD, with the document under --json", () => {
      const { root } = checkout({})
      git(root, "switch", "-q", "--detach")
      const run = context(root)
      assert.equal(run.status, 2)
      assert.match(run.json?.error, /detached/)
      assert.ok(run.json?.remedy)
      assert.deepEqual(run.json?.performed, [])
      assert.equal(run.json?.next, undefined)
    })

    it("stops when the repository has no origin", () => {
      const root = repo({})
      git(root, "symbolic-ref", "HEAD", "refs/heads/main")
      commit(root, "--allow-empty", "-m", "base")
      const run = context(root)
      assert.equal(run.status, 2)
      assert.match(run.json?.error, /origin/)
    })

    it("stops when the fetch fails", () => {
      const { root, bare } = checkout({})
      git(root, "remote", "set-url", "origin", `${bare}-gone`)
      const run = context(root)
      assert.equal(run.status, 2)
      assert.match(run.json?.error, /git fetch/)
    })

    it("stops when gh fails", () => {
      const { root } = checkout({})
      const run = context(root, ["--json"], { exit: 1, stderr: "gh: not logged in\n" })
      assert.equal(run.status, 2)
      assert.match(run.json?.error, /not logged in/)
    })

    it("stops when gh pr list answers a shape it does not read", () => {
      const { root } = checkout({})
      const run = context(root, ["--json"], { stdout: '[{ "number": "seven" }]' })
      assert.equal(run.status, 2)
      assert.match(run.json?.error, /number/)
    })

    it("stops on a flag it does not know, with the usage", () => {
      const run = context(checkout({}).root, ["--nope"])
      assert.equal(run.status, 2)
      assert.match(run.stderr, /Usage: dw-sdlc pr context/)
    })
  })

  it("--help states the answer and the exit codes", () => {
    const run = runBin(["pr", "context", "--help"], checkout({}).root)
    assert.equal(run.status, 0)
    assert.match(run.stdout, /^Usage: dw-sdlc pr context \[--json\]/)
    assert.match(run.stdout, /details/)
    assert.match(run.stdout, /next/)
    assert.match(run.stdout, /Exit 0 .*2 when it cannot run/s)
  })
})
