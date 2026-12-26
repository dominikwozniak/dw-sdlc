// `dw-sdlc pr open` spawned on a throwaway repository with a bare remote and the fake `gh` first on PATH: the rename,
// the push, the pull request created or edited, `--draft` and `--branch`, the refusal on the base or a protected
// branch, the `git` and `gh` calls the command made, the exit codes, the JSON and the plain lines.

import assert from "node:assert/strict"
import { rmSync } from "node:fs"
import { join } from "node:path"
import { describe, it } from "node:test"

import { COMMITTED_FILE } from "../../src/agentic-config.ts"
import { commit, git, repo, type Run, runBin, scratch, write } from "../harness.ts"
import { type Response, fakeGh } from "../pr-harness.ts"

const NONE: Response = { stdout: "[]" }
const OPEN: Response = {
  stdout: JSON.stringify([{ number: 7, url: "https://github.com/o/r/pull/7", title: "feat: old", isDraft: true }])
}
const MAIN: Response = { stdout: JSON.stringify({ defaultBranchRef: { name: "main" } }) }
const CREATED: Response = { stdout: "https://github.com/o/r/pull/12\n" }
const LIST = "pr list --head"
const TITLE = "feat(cli): add pr open"
const PUSHED = "git push -u origin refs/heads/feat/example:refs/heads/feat/example"

type Files = Record<string, string | object>

/** A checkout on `branch` one commit past `origin/main`, whose origin is a bare repository holding `files` on main. */
function checkout(files: Files = {}, branch = "feat/example"): { root: string; bare: string; body: string } {
  const root = repo({ files })
  git(root, "symbolic-ref", "HEAD", "refs/heads/main")
  git(root, "add", "-A")
  commit(root, "--allow-empty", "-m", "base")
  const bare = join(scratch("bare"), "origin.git")
  git(root, "clone", "-q", "--bare", root, bare)
  git(root, "remote", "add", "origin", bare)
  git(root, "fetch", "-q", "origin")
  git(root, "branch", "-q", "--set-upstream-to=origin/main", "main")
  if (branch !== "main") {
    git(root, "switch", "-q", "-c", branch, "--track", "origin/main")
  }
  write(join(root, "change.txt"), "change\n")
  git(root, "add", "change.txt")
  commit(root, "-m", "change")
  const body = join(scratch("body"), "body.md")
  write(body, "Why it changes.\n")
  return { root, bare, body }
}

type Called = Run & { calls: string[]; json: Record<string, any> | undefined }

type Scenario = { list?: Response; create?: Response; edit?: Response; base?: Response }

/** `pr open` in `root`, gh answering each call from `scenario`; `args` after the title and the body file. */
function open(root: string, body: string, args: string[] = ["--json"], scenario: Scenario = {}): Called {
  const gh = fakeGh({
    commands: {
      "repo view": scenario.base ?? MAIN,
      "pr list": scenario.list ?? NONE,
      "pr create": scenario.create ?? CREATED,
      "pr edit": scenario.edit ?? {}
    }
  })
  const ran = runBin(["pr", "open", "--title", TITLE, "--body-file", body, ...args], root, gh.env)
  return { ...ran, calls: gh.calls().map((call) => call.join(" ")), json: parse(ran.stdout) }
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

function stopped(run: Called): Record<string, any> {
  assert.equal(run.status, 2, `exit ${run.status}\nstdout: ${run.stdout}\nstderr: ${run.stderr}`)
  assert.ok(run.json, run.stdout)
  return run.json
}

/** `pr open` stops at exit 2 with nothing performed, and no branch of the remote or the checkout moves. */
function refused({ root, bare, body }: ReturnType<typeof checkout>, args: string[], scenario: Scenario = {}): Called {
  const before = { remote: refsOf(bare), local: refsOf(root), on: branchOf(root) }
  const run = open(root, body, [...args, "--json"], scenario)
  const stop = stopped(run)
  assert.match(stop.remedy, /git switch -c <branch>/)
  assert.deepEqual(stop.performed, [])
  assert.deepEqual({ remote: refsOf(bare), local: refsOf(root), on: branchOf(root) }, before)
  assert.ok(run.calls.every((call) => !/^pr (create|edit)/.test(call)))
  return run
}

/** A run on `feat/example`, tracking `origin/main` as it does, leaves the remote's main where it was. */
function mainStays(config: [string, string] | null, args: string[] = []): { bare: string; root: string } {
  const { root, bare, body } = checkout()
  if (config !== null) {
    git(root, "config", ...config)
  }
  const before = git(bare, "rev-parse", "main")
  ok(open(root, body, [...args, "--json"]))
  assert.equal(git(bare, "rev-parse", "main"), before)
  return { bare, root }
}

const heads = (bare: string): string[] =>
  git(bare, "for-each-ref", "--format=%(refname:short)", "refs/heads").split("\n").filter(Boolean)
const refsOf = (dir: string): string => git(dir, "for-each-ref", "--format=%(refname) %(objectname)", "refs/heads")
const branchOf = (root: string): string => git(root, "rev-parse", "--abbrev-ref", "HEAD").trim()
const upstreamOf = (root: string): string => git(root, "rev-parse", "--abbrev-ref", "@{u}").trim()

describe("dw-sdlc pr open", () => {
  describe("a pull request to create", () => {
    it("pushes with -u to the branch's own name and never to the base, then creates the pull request", () => {
      const { root, bare, body } = checkout()
      const mainBefore = git(bare, "rev-parse", "main").trim()
      const run = open(root, body)
      const { details, next } = ok(run)
      assert.equal(git(bare, "rev-parse", "feat/example").trim(), git(root, "rev-parse", "HEAD").trim())
      assert.equal(git(bare, "rev-parse", "main").trim(), mainBefore)
      assert.equal(upstreamOf(root), "origin/feat/example")
      assert.deepEqual(run.calls, [
        `${LIST} feat/example --state open --json number,url,title,isDraft`,
        "repo view --json defaultBranchRef",
        `pr create --base main --head feat/example --title ${TITLE} --body-file ${body}`
      ])
      assert.deepEqual(details, {
        branch: { name: "feat/example" },
        pushed: "origin/feat/example",
        pullRequest: { number: 12, url: "https://github.com/o/r/pull/12", action: "created", draft: false }
      })
      assert.deepEqual(next, [{ by: "dev", run: "/sdlc-pr-ship 12" }])
    })

    it("takes the base from the config and never asks gh for it", () => {
      const { root, body } = checkout({ [COMMITTED_FILE]: { baseBranch: "develop" } })
      const run = open(root, body)
      ok(run)
      assert.ok(run.calls.includes(`pr create --base develop --head feat/example --title ${TITLE} --body-file ${body}`))
      assert.equal(run.calls.filter((call) => call.startsWith("repo view")).length, 0)
    })

    it("creates a draft with --draft", () => {
      const { root, body } = checkout()
      const run = open(root, body, ["--draft", "--json"])
      const { details } = ok(run)
      assert.ok(
        run.calls.includes(`pr create --base main --head feat/example --title ${TITLE} --body-file ${body} --draft`)
      )
      assert.equal(details.pullRequest.draft, true)
    })

    it("pushes the unpushed commits of a branch that has its own upstream", () => {
      const { root, bare, body } = checkout()
      ok(open(root, body))
      write(join(root, "more.txt"), "more\n")
      git(root, "add", "more.txt")
      commit(root, "-m", "more")
      ok(open(root, body))
      assert.equal(git(bare, "rev-parse", "feat/example").trim(), git(root, "rev-parse", "HEAD").trim())
    })
  })

  describe("a pull request to edit", () => {
    it("edits the open one with the title and the body, creating none", () => {
      const { root, bare, body } = checkout()
      const run = open(root, body, ["--json"], { list: OPEN })
      const { details, next } = ok(run)
      assert.equal(git(bare, "rev-parse", "feat/example").trim(), git(root, "rev-parse", "HEAD").trim())
      assert.deepEqual(run.calls, [
        `${LIST} feat/example --state open --json number,url,title,isDraft`,
        "repo view --json defaultBranchRef",
        `pr edit 7 --title ${TITLE} --body-file ${body}`
      ])
      assert.deepEqual(details.pullRequest, {
        number: 7,
        url: "https://github.com/o/r/pull/7",
        action: "edited",
        draft: true
      })
      assert.deepEqual(next, [{ by: "dev", run: "/sdlc-pr-ship 7" }])
    })

    it("leaves --draft to the pull request that exists", () => {
      const { root, body } = checkout()
      const run = open(root, body, ["--draft", "--json"], { list: OPEN })
      ok(run)
      assert.ok(run.calls.every((call) => !call.includes("--draft")))
    })
  })

  describe("--branch", () => {
    it("renames before the push, so the old name never reaches the remote or gh", () => {
      const { root, bare, body } = checkout({}, "worktree-worker-585-pr-open")
      const run = open(root, body, ["--branch", "pr-open", "--json"])
      const { details } = ok(run)
      assert.equal(branchOf(root), "pr-open")
      assert.equal(upstreamOf(root), "origin/pr-open")
      assert.deepEqual(heads(bare), ["main", "pr-open"])
      assert.ok(run.calls.every((call) => !call.includes("worktree-")))
      assert.ok(run.calls.includes(`pr create --base main --head pr-open --title ${TITLE} --body-file ${body}`))
      assert.deepEqual(details.branch, { name: "pr-open", renamedFrom: "worktree-worker-585-pr-open" })
      assert.equal(details.pushed, "origin/pr-open")
    })

    it("renames to the name the branch has already as nothing", () => {
      const { root, body } = checkout()
      const { details } = ok(open(root, body, ["--branch", "feat/example", "--json"]))
      assert.deepEqual(details.branch, { name: "feat/example" })
    })
  })

  describe("the base and a protected branch", () => {
    const CONFIG = { [COMMITTED_FILE]: { baseBranch: "develop", guardrails: { protectedBranches: ["release"] } } }

    const CASES: [string, string, string[], string][] = [
      ["on the base", "develop", [], "develop"],
      ["on another protected branch", "release", [], "release"],
      ["on a feature branch with --branch naming the base", "feat/example", ["--branch", "develop"], "develop"],
      ["on a feature branch with --branch naming a protected one", "feat/example", ["--branch", "release"], "release"],
      [
        "on the base with --branch naming a feature, which would rename it away",
        "develop",
        ["--branch", "x"],
        "develop"
      ],
      ["on a protected branch with --branch naming a feature", "release", ["--branch", "x"], "release"]
    ]

    for (const [name, branch, args, named] of CASES) {
      it(`refuses ${name}`, () => {
        const run = refused(checkout(CONFIG, branch), args)
        assert.ok(run.json?.error.startsWith(`${named} is the base or a protected branch`), run.json?.error)
      })
    }

    it("refuses when a pull request is already open for the branch", () => {
      refused(checkout(CONFIG, "release"), [], { list: OPEN })
    })

    it("refuses the base gh names, where the config protects nothing", () => {
      const run = refused(checkout({ [COMMITTED_FILE]: { guardrails: { protectedBranches: [] } } }, "main"), [])
      assert.ok(run.calls.includes("repo view --json defaultBranchRef"))
    })

    it("refuses a base that a tag of the same name makes git call heads/<name>", () => {
      const made = checkout({}, "main")
      git(made.root, "tag", "--no-sign", "-m", "main", "main")
      refused(made, [])
    })
  })

  describe("a push git would map to another ref", () => {
    const MAPPINGS: [string, [string, string]][] = [
      ["push.default=upstream", ["push.default", "upstream"]],
      ["a remote.origin.push refspec", ["remote.origin.push", "refs/heads/feat/example:refs/heads/main"]]
    ]

    for (const [name, config] of MAPPINGS) {
      it(`goes to the branch's own name under ${name}`, () => {
        const { bare, root } = mainStays(config)
        assert.equal(git(bare, "rev-parse", "feat/example"), git(root, "rev-parse", "HEAD"))
      })
    }

    it("reads a name opening with + as a name, never as a force push of the rest", () => {
      const { bare } = mainStays(null, ["--branch", "+main"])
      assert.deepEqual(heads(bare), ["+main", "main"])
    })
  })

  describe("the answer", () => {
    it("ends the plain lines with the dev's step", () => {
      const { root, body } = checkout()
      const gh = fakeGh({ commands: { "repo view": MAIN, "pr list": NONE, "pr create": CREATED } })
      const run = runBin(["pr", "open", "--title", TITLE, "--body-file", body], root, gh.env)
      assert.equal(run.status, 0, run.stderr)
      const lines = run.stdout.trimEnd().split("\n")
      assert.deepEqual(lines, [
        "branch feat/example, pushed to origin/feat/example",
        "created pull request #12 https://github.com/o/r/pull/12 — dev: /sdlc-pr-ship 12"
      ])
    })

    it("--help states the flags, the answer and the exit codes", () => {
      const run = runBin(["pr", "open", "--help"], repo())
      assert.equal(run.status, 0, run.stderr)
      const words = ["--title", "--body-file", "--draft", "--branch", "--json", "next", "Exit 0", "2"]
      for (const word of [...words, "protectedBranches", "git switch -c <branch>"]) {
        assert.ok(run.stdout.includes(word), `--help lacks ${word}`)
      }
    })
  })

  describe("cannot run", () => {
    it("stops before any write on a missing title or body file, naming the usage", () => {
      const { root, bare, body } = checkout()
      const gh = fakeGh({ commands: {} })
      const noTitle = runBin(["pr", "open", "--body-file", body, "--json"], root, gh.env)
      assert.equal(noTitle.status, 2)
      assert.match(noTitle.stderr, /--title/)
      const noBody = runBin(["pr", "open", "--title", TITLE, "--json"], root, gh.env)
      assert.equal(noBody.status, 2)
      assert.match(noBody.stderr, /--body-file/)
      assert.deepEqual(heads(bare), ["main"])
      assert.deepEqual(gh.calls(), [])
    })

    it("stops before any write when the body file is not there", () => {
      const { root, bare } = checkout({}, "worktree-worker-1-x")
      const run = open(root, join(scratch("none"), "missing.md"), ["--branch", "x", "--json"])
      const stop = stopped(run)
      assert.match(stop.error, /missing\.md/)
      assert.deepEqual(stop.performed, [])
      assert.equal(branchOf(root), "worktree-worker-1-x")
      assert.deepEqual(heads(bare), ["main"])
      assert.deepEqual(run.calls, [])
    })

    it("stops on an empty title", () => {
      const { root, body } = checkout()
      const run = runBin(["pr", "open", "--title", " ", "--body-file", body, "--json"], root)
      assert.equal(run.status, 2)
      assert.match(JSON.parse(run.stdout).error, /title/)
    })

    it("stops on a detached HEAD", () => {
      const { root, body } = checkout()
      git(root, "switch", "-q", "--detach")
      const stop = stopped(open(root, body))
      assert.match(stop.error, /detached/)
      assert.deepEqual(stop.performed, [])
    })

    it("stops on a branch name git refuses, before the rename", () => {
      const { root, bare, body } = checkout()
      const stop = stopped(open(root, body, ["--branch", "bad name", "--json"]))
      assert.match(stop.error, /bad name/)
      assert.deepEqual(stop.performed, [])
      assert.equal(branchOf(root), "feat/example")
      assert.deepEqual(heads(bare), ["main"])
    })

    it("stops when the new name is taken, with the rename not made", () => {
      const { root, body } = checkout()
      git(root, "branch", "taken")
      const stop = stopped(open(root, body, ["--branch", "taken", "--json"]))
      assert.match(stop.error, /taken/)
      assert.deepEqual(stop.performed, [])
      assert.equal(branchOf(root), "feat/example")
    })

    it("stops when the push fails, listing the rename it made", () => {
      const { root, bare, body } = checkout({}, "worktree-worker-1-x")
      rmSync(bare, { recursive: true, force: true })
      const run = open(root, body, ["--branch", "x", "--json"])
      const stop = stopped(run)
      assert.match(stop.error, /git push/)
      assert.deepEqual(stop.performed, ["git branch -m worktree-worker-1-x x"])
      assert.deepEqual(run.calls, [
        `${LIST} x --state open --json number,url,title,isDraft`,
        "repo view --json defaultBranchRef"
      ])
    })

    it("stops when gh pr create fails, listing the push", () => {
      const { root, body } = checkout()
      const stop = stopped(open(root, body, ["--json"], { create: { exit: 1, stderr: "GraphQL: not allowed\n" } }))
      assert.match(stop.error, /gh pr create failed: GraphQL: not allowed/)
      assert.deepEqual(stop.performed, [PUSHED])
    })

    it("stops when gh pr edit fails, listing the push", () => {
      const { root, body } = checkout()
      const stop = stopped(open(root, body, ["--json"], { list: OPEN, edit: { exit: 1, stderr: "not found\n" } }))
      assert.match(stop.error, /gh pr edit 7 failed: not found/)
      assert.deepEqual(stop.performed, [PUSHED])
    })

    it("stops before any write when gh pr list fails or prints no list", () => {
      const { root, bare, body } = checkout()
      const failed = stopped(open(root, body, ["--json"], { list: { exit: 1, stderr: "no auth\n" } }))
      assert.match(failed.error, /gh pr list failed: no auth/)
      assert.deepEqual(failed.performed, [])
      assert.match(stopped(open(root, body, ["--json"], { list: { stdout: "{}" } })).error, /not a list/)
      assert.deepEqual(heads(bare), ["main"])
    })

    it("stops before the rename and the push when gh cannot name the base", () => {
      const { root, bare, body } = checkout({}, "worktree-worker-1-x")
      const stop = stopped(open(root, body, ["--branch", "x", "--json"], { base: { exit: 1, stderr: "no repo\n" } }))
      assert.match(stop.error, /gh repo view failed: no repo/)
      assert.deepEqual(stop.performed, [])
      assert.equal(branchOf(root), "worktree-worker-1-x")
      assert.deepEqual(heads(bare), ["main"])
    })

    it("stops when gh pr create names no pull request, saying the pull request may exist", () => {
      const { root, body } = checkout()
      const stop = stopped(open(root, body, ["--json"], { create: { stdout: "done\n" } }))
      assert.match(stop.error, /no pull request URL/)
      assert.deepEqual(stop.performed, [PUSHED, "gh pr create"])
    })
  })
})
