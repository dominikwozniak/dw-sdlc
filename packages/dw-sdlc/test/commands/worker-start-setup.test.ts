// `dw-sdlc worker start` before and after the first message: the worktree it makes and sets up when the config
// names `worktree.setup`, and the first message Claude Code refused as an unknown command.

import assert from "node:assert/strict"
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, symlinkSync } from "node:fs"
import { join } from "node:path"
import { describe, it } from "node:test"

import { COMMITTED_FILE } from "../../src/agentic-config.ts"
import { commit, git, repo, runBin, scratch, write } from "../harness.ts"
import { fakeHerdr, layout, listing, type Reply, type Scenario, terminal } from "../hc-harness.ts"

const LEAD = "t1"
const NAME = "worker-9-demo"
const TREE = join(".claude", "worktrees", NAME)
const IGNORED = "node_modules/\n.claude/worktrees/\n.localcfg\nlocal/\nother.log\n"

/** A Lead outside a herdr space whose `hc run` answers `t7`, which reports each of `statuses` and shows each of `screens` in turn. */
function scenario(statuses: string[] = ["done"], ...screens: string[]): Scenario {
  const got: Reply[] = statuses.map((status) => terminal("t7", { name: NAME, parent: LEAD, status }))
  return {
    hc: {
      ls: listing(),
      [`get ${LEAD}`]: terminal(LEAD),
      run: terminal("t7", { name: NAME, parent: LEAD }),
      "get t7": got,
      read: screens.map((stdout) => ({ stdout }))
    },
    "herdr-app": { ls: layout({}) }
  }
}

/** A repository on main with one commit whose config sets `setup`, and files git ignores beside it. */
function configured(setup: string[]): string {
  const root = repo({
    files: {
      [COMMITTED_FILE]: { worktree: { setup } },
      ".gitignore": IGNORED,
      ".worktreeinclude": ".localcfg\nlocal/\n",
      "README.md": "one\n"
    }
  })
  git(root, "symbolic-ref", "HEAD", "refs/heads/main")
  git(root, "add", COMMITTED_FILE, ".gitignore", ".worktreeinclude", "README.md")
  commit(root, "-m", "one")
  write(join(root, ".localcfg"), "mine\n")
  write(join(root, "local", "deep", "f"), "deep\n")
  write(join(root, "other.log"), "log\n")
  return root
}

function start(
  root: string,
  scene: Scenario = scenario(),
  args: string[] = [],
  brief = "/implement #9\n\nGoal.\n",
  env: NodeJS.ProcessEnv = {}
) {
  const herdr = fakeHerdr(scene, LEAD)
  const file = join(scratch("brief"), "brief.md")
  write(file, brief)
  const run = runBin(["worker", "start", "--brief", file, "--name", NAME, ...args], root, { ...herdr.env, ...env })
  const calls = herdr.hcCalls()
  return { ...run, calls, started: calls.some(([verb]) => verb === "run"), tree: join(root, TREE) }
}

describe("dw-sdlc worker start, the setup of the worktree", () => {
  it("runs each command in the Worker's new worktree, in order, before it starts the Worker", () => {
    const root = configured(["mkdir node_modules && pwd > node_modules/where", "echo two >> node_modules/where"])
    const run = start(root)
    assert.equal(run.status, 0, run.stderr)
    assert.equal(readFileSync(join(run.tree, "node_modules", "where"), "utf8"), `${realpathSync(run.tree)}\ntwo\n`)
    assert.equal(git(run.tree, "rev-parse", "--abbrev-ref", "HEAD").trim(), `worktree-${NAME}`)
    const call = run.calls.find(([verb]) => verb === "run") ?? []
    assert.equal(call[call.indexOf("--worktree") + 1], NAME)
    assert.equal(call[call.indexOf("--cwd") + 1], root)
  })

  it("copies what .worktreeinclude names and git ignores before the setup, and nothing else", () => {
    const run = start(configured(["cat .localcfg local/deep/f > local/seen"]))
    assert.equal(run.status, 0, run.stderr)
    assert.equal(readFileSync(join(run.tree, "local", "seen"), "utf8"), "mine\ndeep\n")
    assert.equal(existsSync(join(run.tree, "other.log")), false)
  })

  it("branches from origin's tip, with no upstream, when the checkout is behind", () => {
    const root = configured(["true"])
    const origin = join(scratch("origin"), "origin.git")
    git(root, "init", "-q", "--bare", "-b", "main", origin)
    git(root, "remote", "add", "origin", origin)
    const behind = git(root, "rev-parse", "HEAD").trim()
    write(join(root, "README.md"), "two\n")
    commit(root, "-am", "two")
    const tip = git(root, "rev-parse", "HEAD").trim()
    git(root, "push", "-q", "origin", "main")
    git(root, "remote", "set-head", "origin", "main")
    git(root, "reset", "-q", "--hard", behind)
    git(root, "update-ref", "refs/remotes/origin/main", behind)

    const run = start(root)
    assert.equal(run.status, 0, run.stderr)
    assert.equal(git(run.tree, "rev-parse", "HEAD").trim(), tip)
    assert.equal(git(run.tree, "for-each-ref", "--format=%(upstream)", `refs/heads/worktree-${NAME}`).trim(), "")
  })

  it("starts no Worker when a command fails, shows its output, and sets the same worktree up on the next start", () => {
    const root = configured(["echo from-the-setup; test -e ../../../fixed", "touch node_modules-made"])
    const failed = start(root, scenario(), ["--json"])
    assert.equal(failed.status, 2)
    assert.equal(failed.started, false)
    assert.match(failed.stderr, /worktree\.setup failed in .*worker-9-demo.*exited 1/)
    assert.match(failed.stderr, /^from-the-setup$/m)
    assert.equal(existsSync(join(failed.tree, "node_modules-made")), false)
    const { error, remedy, performed } = JSON.parse(failed.stdout)
    assert.match(error, /exited 1/)
    assert.match(remedy, /start the Worker again/)
    assert.deepEqual(
      performed.map(({ action, ok }: { action: string; ok: boolean }) => [action, ok]),
      [
        ["git worktree add", true],
        ["worktree.setup", false]
      ]
    )
    assert.deepEqual(performed[1].output, ["from-the-setup"])

    write(join(root, "fixed"), "")
    const again = start(root)
    assert.equal(again.status, 0, again.stderr)
    assert.equal(existsSync(join(again.tree, "node_modules-made")), true)
  })

  it("leaves a branch of the Worker's name alone, and starts no Worker", () => {
    const root = configured(["true"])
    git(root, "branch", `worktree-${NAME}`)
    const run = start(root)
    assert.equal(run.status, 2)
    assert.equal(run.started, false)
    assert.match(run.stderr, /already exists/)
    assert.match(run.stderr, /another --name/)
  })

  it("brings a worktree an earlier start left to origin's tip, and keeps the files already copied", () => {
    const root = configured(["test -e README.md && git log -1 --format=%s > local/head"])
    const first = start(root)
    assert.equal(first.status, 0, first.stderr)
    write(join(first.tree, ".localcfg"), "changed\n")
    write(join(root, "README.md"), "two\n")
    commit(root, "-am", "two")
    const again = start(root)
    assert.equal(again.status, 0, again.stderr)
    assert.equal(readFileSync(join(again.tree, "local", "head"), "utf8"), "two\n")
    assert.equal(readFileSync(join(again.tree, ".localcfg"), "utf8"), "changed\n")
  })

  it("runs no setup in the worktree of a live session", () => {
    const root = configured(["echo ran >> node_modules-made"])
    const first = start(root)
    assert.equal(first.status, 0, first.stderr)
    git(root, "worktree", "lock", "--reason", "held by hand", first.tree)
    const run = start(root)
    assert.equal(run.status, 2)
    assert.equal(run.started, false)
    assert.match(run.stderr, /worker-9-demo is locked: held by hand/)
    assert.match(run.stderr, /another --name/)
    assert.equal(readFileSync(join(run.tree, "node_modules-made"), "utf8"), "ran\n")
  })

  it("runs no setup where the folder of a crashed Worker's worktree is gone", () => {
    const root = configured(["echo ran >> node_modules-made"])
    const first = start(root)
    assert.equal(first.status, 0, first.stderr)
    const gone = "claude session x (pid 2147483646 start Tue Dec 29 09:21:31 2026)"
    git(root, "worktree", "lock", "--reason", gone, first.tree)
    rmSync(first.tree, { recursive: true })
    const run = start(root)
    assert.equal(run.status, 2)
    assert.equal(run.started, false)
    assert.match(run.stderr, /is no checkout/)
    assert.equal(existsSync(run.tree), false)
  })

  it("says so when it cannot move a kept worktree to origin's tip, and drops the note of a setup that then fails", () => {
    const root = configured(["test ! -e ../../../broken"])
    const first = start(root)
    assert.equal(first.status, 0, first.stderr)
    const note = git(first.tree, "rev-parse", "--path-format=absolute", "--git-path", "dw-sdlc-setup").trim()
    assert.equal(existsSync(note), true)
    write(join(first.tree, "README.md"), "edited by the setup\n")
    write(join(root, "README.md"), "two\n")
    commit(root, "-am", "two")
    write(join(root, "broken"), "")
    const again = start(root)
    assert.equal(again.status, 2)
    assert.match(again.stderr, /warning: .*stays on its own commit/)
    assert.equal(readFileSync(join(first.tree, "README.md"), "utf8"), "edited by the setup\n")
    assert.equal(existsSync(note), false)
  })

  it("never takes a worktree whose checkout was cut off for a good one", () => {
    const root = configured(["true"])
    write(join(root, ".gitattributes"), "README.md filter=slow\n")
    git(root, "add", ".gitattributes")
    commit(root, "-m", "slow")
    git(root, "config", "filter.slow.smudge", "sleep 20; cat")
    const cut = start(root, scenario(), [], undefined, { DW_SDLC_LIMIT_MS: "3000" })
    assert.equal(cut.status, 2)
    assert.match(cut.stderr, /worktree could not be made: .*did not answer/)
    git(root, "config", "filter.slow.smudge", "cat")
    const again = start(root)
    assert.equal(again.status, 2, again.stderr)
    assert.equal(again.started, false)
  })

  it("finds the worktree again behind a linked .claude/worktrees", () => {
    const root = configured(["true"])
    mkdirSync(join(root, ".claude"))
    symlinkSync(scratch("trees"), join(root, ".claude", "worktrees"))
    assert.equal(start(root).status, 0)
    const again = start(root)
    assert.equal(again.status, 0, again.stderr)
  })

  it("lists the worktree and the setup it ran when hc run then fails", () => {
    const scene = scenario()
    const run = start(
      configured(["true"]),
      { ...scene, hc: { ...scene.hc, run: { exit: 1, stderr: "hc: name taken\n" } } },
      ["--json"]
    )
    assert.equal(run.status, 2)
    const { performed } = JSON.parse(run.stdout)
    assert.deepEqual(
      performed.map(({ action }: { action: string }) => action),
      ["git worktree add", "worktree.setup"]
    )
  })

  it("leaves the worktree to Claude Code when the config names no setup", () => {
    const run = start(configured([]))
    assert.equal(run.status, 0, run.stderr)
    assert.equal(existsSync(run.tree), false)
  })
})

/** The screen Claude Code 2.1.358 leaves when it does not know `command`. */
const screen = (command: string): string =>
  `Claude Code\n∷ Unknown command: ${command}. Did you mean /help?\n∷ Args from unknown skill: #9\n❯\n`

describe("dw-sdlc worker start, a first message Claude Code refused", () => {
  it("is not delivered, though the status read working for a moment", () => {
    const run = start(repo(), scenario(["working", "idle"], "", screen("/implement")), ["--json"])
    assert.equal(run.status, 1)
    assert.match(run.stderr, /not delivered: Claude Code answered Unknown command: \/implement/)
    const answer = JSON.parse(run.stdout)
    assert.equal(answer.delivered, false)
    assert.equal(answer.next[0].run, "hc read t7 --lines 60")
  })

  it("is not delivered for a Brief with an empty line before its command", () => {
    const run = start(repo(), scenario(["working", "idle"], "", screen("/implement")), [], "\n/implement #9\n")
    assert.equal(run.status, 1)
    assert.match(run.stderr, /Unknown command: \/implement/)
  })

  it("is told at once from an idle terminal, without waiting for the time to run out", () => {
    const run = start(repo(), scenario(["idle"], screen("/implement")))
    assert.equal(run.status, 1)
    assert.match(run.stderr, /Unknown command: \/implement/)
  })

  it("is not delivered when the terminal turns idle before the refusal is on its screen", () => {
    const run = start(repo(), scenario(["working", "idle", "idle"], "", "", screen("/implement")))
    assert.equal(run.status, 1)
    assert.match(run.stderr, /Unknown command: \/implement/)
  })

  it("is delivered when the Worker keeps working, and when the screen names another command", () => {
    const working = start(repo(), scenario(["working", "working"], "", ""))
    assert.equal(working.status, 0, working.stderr)
    const other = start(repo(), scenario(["idle", "done"], screen("/implement-spec")))
    assert.equal(other.status, 0, other.stderr)
  })

  it("reads no screen for a Brief that opens with no command", () => {
    const run = start(repo(), scenario(["working"]), [], "Goal: do the thing.\n")
    assert.equal(run.status, 0, run.stderr)
    assert.equal(
      run.calls.some(([verb]) => verb === "read"),
      false
    )
  })
})
