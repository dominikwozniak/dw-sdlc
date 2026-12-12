// `dw-sdlc lead start --dry-run`: starts nothing, exits 0 unless an argument is bad, and answers canStart, its
// reason, the name, the first message and the config of a Recap, agreeing with each refusal of a real start.

import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { LOCAL_FILE } from "../../src/agentic-config.ts"
import { terminal } from "../hc-harness.ts"
import { CALLER, linkedWorktree, NAME, scenario, SPACE, start } from "../lead-harness.ts"

const PROMPT = "/sdlc-delegate #326"
const DEFAULTS = {
  footprint: "github",
  worker: { command: "claude", model: "sonnet", effort: "medium" },
  gate: { command: null }
}

type Answer = { details: Record<string, unknown>; next: unknown[] }

function dry(args: string[], scene = scenario(), over: Parameters<typeof start>[2] = {}) {
  const run = start([...args, "--dry-run", "--json"], scene, over)
  assert.equal(run.status, 0, run.stderr)
  return { ...run, answer: JSON.parse(run.stdout) as Answer }
}

describe("dw-sdlc lead start --dry-run", () => {
  it("starts nothing and answers that a Lead can start, with its name, its first message and the config", () => {
    const run = dry(["#326"])
    assert.deepEqual(run.answer, {
      details: { canStart: true, name: NAME, prompt: PROMPT, ...DEFAULTS },
      next: [{ by: "agent", run: "dw-sdlc lead start '#326' --json" }]
    })
    assert.deepEqual(run.hc, [["get", CALLER, "--json"]], "it reads the caller and starts no terminal")
    assert.deepEqual(run.app, [])
    assert.deepEqual(run.gh, [["issue", "view", "326", "--json", "title"]])
  })

  it("carries every ticket and --name into the start it names as next", () => {
    const run = dry(["#326", "#330:opus/high", "fable", "xhigh", "--name", "lead-my-words"])
    assert.equal(run.answer.details.name, "lead-my-words")
    assert.equal(run.answer.details.prompt, "/sdlc-delegate #326 #330:opus/high fable xhigh")
    assert.deepEqual(run.answer.next, [
      {
        by: "agent",
        run: "dw-sdlc lead start '#326' '#330:opus/high' fable xhigh --name lead-my-words --json"
      }
    ])
    assert.deepEqual(run.gh, [], "--name reads nothing")
  })

  it("carries the config of a Recap: worker, gate and, under footprint local, the Brief folder", () => {
    const files = {
      [LOCAL_FILE]: { footprint: "local", worker: { model: "opus", effort: "xhigh" }, gate: { command: "pnpm check" } }
    }
    const { answer, root } = dry(["#326"], scenario(), { files })
    assert.deepEqual(answer.details, {
      canStart: true,
      name: NAME,
      prompt: PROMPT,
      footprint: "local",
      worker: { command: "claude", model: "opus", effort: "xhigh" },
      gate: { command: "pnpm check" },
      briefDir: `${root}/.git/dw-sdlc/briefs`
    })
  })

  it("says it cannot start outside herdr, calling no hc, and gives the Worker's line for an issue to write", () => {
    const run = dry(["#326"], scenario(), { env: { HC_TERMINAL_ID: "" } })
    assert.deepEqual(run.answer, {
      details: {
        canStart: false,
        reason: "outside herdr: $HC_TERMINAL_ID is not set",
        name: NAME,
        prompt: PROMPT,
        ...DEFAULTS
      },
      next: [
        {
          by: "agent",
          do: "write the Brief to a file, then run dw-sdlc worker line --brief <file> --ticket #326 --json and give the dev its line"
        }
      ]
    })
    assert.deepEqual(run.hc, [])
  })

  it("says it cannot start in a Worker", () => {
    const scene = scenario()
    scene.hc[`get ${CALLER}`] = terminal(CALLER, { labels: { role: "worker", "herdr.space": SPACE } })
    const run = dry(["#326"], scene)
    assert.equal(run.answer.details.canStart, false)
    assert.equal(run.answer.details.reason, "in a Worker, t1: a Worker starts no session")
    assert.deepEqual(run.hc, [["get", CALLER, "--json"]])
  })

  it("says it cannot start in a linked worktree, and a Worker there is named as the Worker", () => {
    const { linked } = linkedWorktree()
    const run = dry(["#326"], scenario(), { root: linked })
    assert.equal(run.answer.details.canStart, false)
    assert.equal(
      run.answer.details.reason,
      `in a linked worktree, ${linked}: lead start starts a Lead from the main checkout only`
    )

    const scene = scenario()
    scene.hc[`get ${CALLER}`] = terminal(CALLER, { labels: { role: "worker" } })
    const worker = dry(["#326"], scene, { root: linked })
    assert.equal(worker.answer.details.reason, "in a Worker, t1: a Worker starts no session")
  })

  it("says it cannot start when worker.command holds no command, as a real start refuses", () => {
    const files = { [LOCAL_FILE]: { worker: { command: "--worktree x" } } }
    const run = dry(["#326"], scenario(), { files })
    assert.equal(run.answer.details.canStart, false)
    assert.equal(run.answer.details.reason, "worker.command holds no command")
  })

  it("gives a Brief file's Worker line as a run step, named after the file, reading no gh", () => {
    const path = "/repo/.git/dw-sdlc/briefs/worker-release-tag-links.md"
    const run = dry([path], scenario(), { env: { HC_TERMINAL_ID: "" } })
    assert.equal(run.answer.details.name, "lead-release-tag-links")
    assert.deepEqual(run.answer.next, [{ by: "agent", run: `dw-sdlc worker line --brief ${path} --json` }])
    assert.deepEqual(run.gh, [])
  })

  it("gives a spec's Worker line to write, with no ticket", () => {
    const files = { "docs/spec.md": "# Skills that follow the CLI\n" }
    const run = dry(["docs/spec.md"], scenario(), { env: { HC_TERMINAL_ID: "" }, files })
    assert.equal(run.answer.details.name, "lead-skills-that-follow")
    assert.deepEqual(run.answer.next, [
      {
        by: "agent",
        do: "write the Brief to a file, then run dw-sdlc worker line --brief <file> --json and give the dev its line"
      }
    ])
  })

  it("answers canStart and the config with no ticket, for work not yet filed, naming nothing and reading no gh", () => {
    const can = dry([])
    assert.deepEqual(can.answer, { details: { canStart: true, ...DEFAULTS }, next: [] })
    assert.deepEqual(can.gh, [])

    const cannot = dry([], scenario(), { env: { HC_TERMINAL_ID: "" } })
    assert.deepEqual(cannot.answer, {
      details: { canStart: false, reason: "outside herdr: $HC_TERMINAL_ID is not set", ...DEFAULTS },
      next: [
        {
          by: "agent",
          do: "write the Brief to a file, then run dw-sdlc worker line --brief <file> --json and give the dev its line"
        }
      ]
    })
  })

  it("answers one line for a person, ending with the step", () => {
    const can = start(["#326", "--dry-run"], scenario())
    assert.equal(can.status, 0, can.stderr)
    assert.equal(can.stdout, `can start ${NAME}: ${PROMPT} — agent: dw-sdlc lead start '#326' --json\n`)

    const cannot = start(["#326", "--dry-run"], scenario(), { env: { HC_TERMINAL_ID: "" } })
    assert.equal(cannot.status, 0, cannot.stderr)
    assert.match(
      cannot.stdout,
      new RegExp(`^cannot start ${NAME}: outside herdr: \\$HC_TERMINAL_ID is not set — agent: write`)
    )
  })

  it("exits 2 for a bad argument, a spec it cannot read or a bad name, even as a dry run", () => {
    const bad = start(["fable", "--dry-run", "--json"], scenario())
    assert.equal(bad.status, 2)
    assert.match(JSON.parse(bad.stdout).error, /the first ticket is an issue/)

    const spec = start(["missing.md", "--dry-run", "--json"], scenario())
    assert.equal(spec.status, 2)
    assert.match(JSON.parse(spec.stdout).error, /cannot read the spec missing\.md/)
  })

  it("still answers canStart when gh cannot read the issue's title, with no name and the problem", () => {
    const unread = { "issue view": { stderr: "not found", exit: 1 } }
    const run = dry(["#326"], scenario(), { gh: unread })
    assert.equal(run.answer.details.canStart, true)
    assert.equal(run.answer.details.name, undefined)
    assert.equal(run.answer.details.prompt, PROMPT)
    assert.match(String(run.answer.details.nameProblem), /gh cannot read issue #326: not found/)
    assert.deepEqual(run.answer.next, [{ by: "agent", run: "dw-sdlc lead start '#326' --json" }])

    const cannot = dry(["#326"], scenario(), { gh: unread, env: { HC_TERMINAL_ID: "" } })
    assert.equal(cannot.answer.details.canStart, false)
    assert.match(String(cannot.answer.details.reason), /outside herdr/)
  })
})
