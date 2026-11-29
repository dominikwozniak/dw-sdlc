// `dw-sdlc session name` and `session ls` spawned with a fake hc and herdr-app first on PATH: the exact label
// and tab calls on the calling terminal and no other, every live session with its role, and the refusals
// outside herdr and on a bad name or role.

import assert from "node:assert/strict"
import { join } from "node:path"
import { describe, it } from "node:test"

import { commit, git, repo, runBin, scratch, write } from "../harness.ts"
import { fakeHerdr, layout, type Listed, listing, type Scenario, terminal } from "../hc-harness.ts"

const CALLER = "t1"

function name(args: string[], scene: Scenario, env: NodeJS.ProcessEnv = {}) {
  const herdr = fakeHerdr(scene, CALLER)
  const run = runBin(["session", "name", ...args], repo(), { ...herdr.env, ...env })
  return { ...run, hc: herdr.hcCalls(), app: herdr.appCalls() }
}

/** The scenario of a session herdr holds under `held`, none by default, for `hc get` and a label that succeeds. */
function named(held?: { name?: string; role?: string }): Scenario {
  return {
    hc: {
      get: terminal(CALLER, {
        ...(held?.name === undefined ? {} : { name: held.name }),
        labels: held?.role === undefined ? {} : { role: held.role }
      }),
      label: { stdout: "{}" }
    },
    "herdr-app": { ls: layout({ tb2: [CALLER, "t9"] }), "do tab.rename": { stdout: "{}" } }
  }
}
const NAMED = named()
const GET = ["get", CALLER, "--json"]

describe("dw-sdlc session name", () => {
  it("builds the name, labels the calling terminal and renames its tab, touching no other", () => {
    const run = name(["lead-489-helper", "--role", "lead"], NAMED)
    assert.equal(run.status, 0, run.stderr)
    assert.deepEqual(run.hc, [GET, ["label", CALLER, "role=lead", "name=lead-489-helper"]])
    assert.deepEqual(run.app, [["ls"], ["do", "tab.rename", "--id", "tb2", "--name", "lead-489-helper"]])
    assert.equal(
      run.stdout,
      `named ${CALLER} lead-489-helper (role=lead) — agent: tell the dev the name and where the topic came from\n`
    )
    assert.equal(run.stderr, "")
  })

  it("adds the prefix of the role when the topic lacks it, and keeps it when it has it", () => {
    for (const [topic, role, built] of [
      ["489-helper", "lead", "lead-489-helper"],
      ["lead-489-helper", "lead", "lead-489-helper"],
      ["12-fix", "worker", "worker-12-fix"],
      ["worker-12-fix", "worker", "worker-12-fix"],
      ["lead-12", "worker", "worker-lead-12"]
    ] as const) {
      const run = name([topic, "--role", role], NAMED)
      assert.equal(run.status, 0, `${topic}: ${run.stderr}`)
      assert.deepEqual(run.hc[1], ["label", CALLER, `role=${role}`, `name=${built}`], topic)
    }
  })

  it("lowercases the topic, also before it looks for the prefix", () => {
    const run = name(["Lead-489-HELPER", "--role", "lead"], NAMED)
    assert.equal(run.status, 0, run.stderr)
    assert.deepEqual(run.hc[1], ["label", CALLER, "role=lead", "name=lead-489-helper"])
  })

  it("cuts the name to 32 characters, the prefix included", () => {
    const run = name(["a".repeat(40), "--role", "worker"], NAMED)
    assert.equal(run.status, 0, run.stderr)
    assert.deepEqual(run.hc[1], ["label", CALLER, "role=worker", `name=worker-${"a".repeat(25)}`])
    const long = name([`lead-${"b".repeat(40)}`, "--role", "lead"], NAMED, {})
    assert.deepEqual(long.hc[1], ["label", CALLER, "role=lead", `name=lead-${"b".repeat(27)}`])
  })

  it("answers { name, previous, renamed } and the agent's step as JSON", () => {
    const run = name(["Fix-Links", "--role", "worker", "--json"], named({ name: "worker-old", role: "worker" }))
    assert.equal(run.status, 0, run.stderr)
    assert.deepEqual(JSON.parse(run.stdout), {
      details: { name: "worker-fix-links", previous: "worker-old", renamed: true },
      next: [{ by: "agent", do: "tell the dev the name and where the topic came from" }]
    })
  })

  it("answers previous null for a terminal herdr holds no name for", () => {
    const run = name(["489-helper", "--role", "lead", "--json"], NAMED)
    assert.deepEqual(JSON.parse(run.stdout).details, { name: "lead-489-helper", previous: null, renamed: true })
  })

  it("renames nothing when herdr already holds the name", () => {
    const run = name(["Lead-489-Helper", "--role", "lead", "--json"], named({ name: "lead-489-helper", role: "lead" }))
    assert.equal(run.status, 0, run.stderr)
    assert.deepEqual(run.hc, [GET])
    assert.deepEqual(run.app, [])
    assert.deepEqual(JSON.parse(run.stdout), {
      details: { name: "lead-489-helper", previous: "lead-489-helper", renamed: false },
      next: [{ by: "agent", do: "tell the dev this session already has that name" }]
    })
    const plain = name(["489-helper", "--role", "lead"], named({ name: "lead-489-helper", role: "lead" }))
    assert.equal(
      plain.stdout,
      `${CALLER} already holds lead-489-helper — agent: tell the dev this session already has that name\n`
    )
  })

  it("sets only the role label when herdr holds the name under another role", () => {
    const run = name(["489-helper", "--role", "lead", "--json"], named({ name: "lead-489-helper" }))
    assert.equal(run.status, 0, run.stderr)
    assert.deepEqual(run.hc, [GET, ["label", CALLER, "role=lead", "name=lead-489-helper"]])
    assert.deepEqual(run.app, [])
    assert.equal(JSON.parse(run.stdout).details.renamed, false)
  })

  it("names a Worker the dev started by hand", () => {
    const run = name(["12-fix", "--role", "worker"], NAMED)
    assert.equal(run.status, 0, run.stderr)
    assert.deepEqual(run.hc[1], ["label", CALLER, "role=worker", "name=worker-12-fix"])
  })

  it("names a Worker that sits in a linked worktree, the session the dev started by hand", () => {
    const main = repo()
    write(join(main, "README.md"), "x\n")
    git(main, "add", "README.md")
    commit(main, "-m", "init")
    const linked = join(scratch("linked"), "wt")
    git(main, "worktree", "add", "-q", linked, "-b", "feature")
    const herdr = fakeHerdr(named({ role: "worker" }), CALLER)
    const run = runBin(["session", "name", "worker-12-fix", "--role", "worker"], linked, herdr.env)
    assert.equal(run.status, 0, run.stderr)
    assert.deepEqual(herdr.hcCalls()[1], ["label", CALLER, "role=worker", "name=worker-12-fix"])
  })

  it("keeps the label and says so when the tab cannot be renamed", () => {
    const run = name(["x", "--role", "lead"], {
      hc: { get: terminal(CALLER), label: { stdout: "{}" } },
      "herdr-app": { ls: layout({ tb2: [CALLER] }), "do tab.rename": { exit: 1, stdout: '{"error":"no such tab"}' } }
    })
    assert.equal(run.status, 0, run.stderr)
    assert.match(run.stderr, /could not rename the tab of t1: no such tab/)
  })

  it("stops when hc refuses the label, before it touches the tab", () => {
    const run = name(["x", "--role", "lead"], {
      hc: { get: terminal(CALLER), label: { exit: 1, stderr: "hc: no terminal t1\n" } },
      "herdr-app": {}
    })
    assert.equal(run.status, 2)
    assert.match(run.stderr, /hc label t1 failed/)
    assert.deepEqual(run.app, [])
  })

  it("stops when hc cannot read the terminal, before it labels anything", () => {
    const run = name(["x", "--role", "lead"], { hc: { get: { exit: 1, stderr: "hc: boom\n" } } })
    assert.equal(run.status, 2)
    assert.match(run.stderr, /hc get t1/)
    assert.deepEqual(run.hc, [GET])
  })

  it("refuses outside herdr, and a bad topic or role, before any call", () => {
    const outside = name(["lead-x", "--role", "lead"], {}, { HC_TERMINAL_ID: "" })
    assert.equal(outside.status, 2)
    assert.match(outside.stderr, /outside herdr/)
    for (const args of [
      ["--role", "lead"],
      ["Bad Name", "--role", "lead"],
      ["x"],
      ["x", "--role", "boss"],
      ["a", "b", "--role", "lead"]
    ]) {
      const run = name(args, NAMED)
      assert.equal(run.status, 2, args.join(" "))
      assert.deepEqual(run.hc, [], args.join(" "))
    }
  })

  it("refuses a bad character past the 32nd, which the cut would hide", () => {
    const run = name([`${"a".repeat(40)}!`, "--role", "worker"], NAMED)
    assert.equal(run.status, 2)
    assert.deepEqual(run.hc, [])
  })

  it("answers a bad topic under --json as { error, remedy, performed } on stdout", () => {
    const run = name(["Bad Name", "--role", "lead", "--json"], NAMED)
    assert.equal(run.status, 2)
    assert.match(JSON.parse(run.stdout).error, /the topic "Bad Name" holds a character outside/)
  })
})

const LEAD: Listed = {
  address: "t1",
  name: "lead-9-demo",
  cwd: "/work/repo",
  status: "done",
  where: "repo / lead-9-demo"
}
const WORKER: Listed = {
  address: "t4",
  name: "worker-9-a",
  parent: "t1",
  cwd: "/work/repo/.claude/worktrees/a",
  status: "working"
}
const PLAIN: Listed = { address: "t5", cwd: "/work/other", where: "other / 2" }

/** `session ls` with the calls in order answered: the Leads, the Workers, then every live terminal. */
function ls(args: string[] = []) {
  const herdr = fakeHerdr({ hc: { ls: [listing(LEAD), listing(WORKER), listing(LEAD, WORKER, PLAIN)] } }, CALLER)
  return { ...runBin(["session", "ls", ...args], repo(), herdr.env), hc: herdr.hcCalls() }
}

describe("dw-sdlc session ls", () => {
  it("lists every live session with its role, name, status and folder", () => {
    const run = ls()
    assert.equal(run.status, 0, run.stderr)
    assert.deepEqual(run.hc, [
      ["ls", "--json", "--label", "role=lead"],
      ["ls", "--json", "--label", "role=worker"],
      ["ls", "--json"]
    ])
    assert.equal(
      run.stdout,
      [
        "ROLE    NAME         ADDRESS  STATUS   FOLDER",
        "lead    lead-9-demo  t1       done     /work/repo",
        "worker  worker-9-a   t4       working  /work/repo/.claude/worktrees/a",
        "-       2            t5       unknown  /work/other",
        ""
      ].join("\n")
    )
  })

  it("prints the same as JSON on request", () => {
    const run = ls(["--json"])
    assert.equal(run.status, 0, run.stderr)
    assert.deepEqual(JSON.parse(run.stdout)[1], {
      role: "worker",
      name: "worker-9-a",
      address: "t4",
      status: "working",
      folder: "/work/repo/.claude/worktrees/a"
    })
  })
})

describe("the session commands' usage", () => {
  it("lists them in the bin's usage and prints each one's options outside herdr", () => {
    const usage = runBin(["--help"], repo(), { HC_TERMINAL_ID: "" })
    assert.match(usage.stdout, /^ {2}session name {2,}name this session as a Lead or a Worker in herdr$/m)
    assert.match(usage.stdout, /^ {2}session ls {2,}list every live herdr session with its role and name$/m)
    for (const command of ["name", "ls"]) {
      const run = runBin(["session", command, "--help"], repo(), { HC_TERMINAL_ID: "" })
      assert.equal(run.status, 0, `${command}: ${run.stderr}`)
      assert.match(run.stdout, new RegExp(`^Usage: dw-sdlc session ${command}`))
    }
  })

  it("states --role, the answer and the exit codes in session name --help", () => {
    const { stdout } = runBin(["session", "name", "--help"], repo(), { HC_TERMINAL_ID: "" })
    assert.match(stdout, /^Usage: dw-sdlc session name <topic> --role lead\|worker \[--json\]/)
    assert.match(stdout, /details holds name, previous .* and renamed/s)
    assert.match(stdout, /^Exit 0 named/m)
    assert.match(stdout, /Exit 2 when it cannot run/)
  })
})
