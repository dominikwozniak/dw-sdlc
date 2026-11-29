// `dw-sdlc worker plan` spawned with a fake gh and a fake hc first on PATH: the steps it hands the Lead for each
// Worker in flight or reported, riding on wait, park and done, never on act.

import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { delegation, type Issue, type Worker } from "../plan-harness.ts"

const issues = (...numbers: number[]): Issue[] => numbers.map((number) => ({ number, title: `Piece ${number}` }))

/** A Worker of the Lead on `#<n>`. */
const worker = (n: number, over: Partial<Worker> = {}): Worker => ({
  address: `t${n + 10}`,
  name: `worker-${n}-piece-${n}`,
  ticket: `#${n}`,
  ...over
})

describe("dw-sdlc worker plan: the steps for each Worker", () => {
  it("reads a blocked Worker's screen and tells the dev what it asks, never answering the dialog", () => {
    const scene = delegation({ issues: issues(1), workers: [worker(1, { status: "blocked" })] })
    const run = scene.plan(["#1", "--json"])
    assert.equal(run.status, 20, run.stderr)
    assert.deepEqual(run.json().next, [
      { by: "agent", run: "hc read t11 --lines 40" },
      { by: "agent", do: "worker-1-piece-1 (t11): tell the dev what it asks; never answer the dialog" }
    ])
  })

  it("reads the screen of a Worker in error, and of one finished with no verdict, and tells the dev", () => {
    const scene = delegation({
      issues: issues(1, 2),
      workers: [worker(1, { status: "error" }), worker(2, { state: "finished" })]
    })
    const run = scene.plan(["#1", "#2", "--json"])
    assert.equal(run.status, 20, run.stderr)
    assert.deepEqual(run.json().next, [
      { by: "agent", run: "hc read t11 --lines 40" },
      { by: "agent", do: "worker-1-piece-1 (t11): tell the dev" },
      { by: "agent", run: "hc read t12 --lines 40" },
      { by: "agent", do: "worker-2-piece-2 (t12): tell the dev" }
    ])
  })

  it("reads the screen of a Worker whose terminal finished after a wait or an act line, since it never ended", () => {
    const scene = delegation({
      issues: issues(1, 2),
      workers: [worker(1, { state: "finished", verdict: "wait" }), worker(2, { state: "finished", verdict: "act" })]
    })
    const run = scene.plan(["#1", "#2", "--json"])
    assert.deepEqual(run.json().next.slice(0, 4), [
      { by: "agent", run: "hc read t11 --lines 40" },
      { by: "agent", do: "worker-1-piece-1 (t11): tell the dev" },
      { by: "agent", run: "hc read t12 --lines 40" },
      { by: "agent", do: "worker-2-piece-2 (t12): tell the dev" }
    ])
  })

  it("has the Lead read the Recap of each Worker that reported, on every call while its terminal lives", () => {
    const scene = delegation({
      issues: issues(1, 2, 3, 4),
      workers: [
        worker(1, { status: "done", verdict: "act" }),
        worker(2, { status: "idle", verdict: "park" }),
        worker(3, { status: "done", verdict: "done" }),
        worker(4, { state: "finished", verdict: "done" })
      ]
    })
    const expected = [
      { by: "agent", do: "worker-1-piece-1 (t11): read the Recap it sent" },
      { by: "agent", do: "worker-2-piece-2 (t12): read the Recap it sent" },
      { by: "agent", do: "worker-3-piece-3 (t13): read the Recap it sent" }
    ]
    const first = scene.plan(["#1", "#2", "#3", "#4", "--json"])
    assert.equal(first.status, 20, first.stderr)
    assert.deepEqual(first.json().next, expected)
    assert.deepEqual(scene.plan(["--json"]).json().next, expected, "a second call hands the same reads")
  })

  it("hands no step for a Worker whose report is a wait line, nor for one that works", () => {
    const scene = delegation({
      issues: issues(1, 2),
      workers: [worker(1, { status: "done", verdict: "wait" }), worker(2, { status: "working" })]
    })
    const run = scene.plan(["#1", "#2", "--json"])
    assert.equal(run.status, 20, run.stderr)
    assert.deepEqual(run.json().next, [])
  })

  it("has the Lead read the screen of a Worker whose turn ended with no report, and relay no grilling round", () => {
    const scene = delegation({
      issues: issues(1, 2),
      workers: [worker(1, { status: "done" }), worker(2, { status: "idle" })]
    })
    const run = scene.plan(["#1", "#2", "--json"])
    assert.equal(run.status, 20, run.stderr)
    const words = "read its screen; a grilling round waits on the dev in its terminal, relay none"
    assert.deepEqual(run.json().next, [
      { by: "agent", do: `worker-1-piece-1 (t11): ${words}` },
      { by: "agent", do: `worker-2-piece-2 (t12): ${words}` }
    ])
  })
})

describe("dw-sdlc worker plan: where the Workers' steps ride", () => {
  it("never on act: next holds the starts alone, and the next call hands the reads", () => {
    const scene = delegation({
      issues: issues(1, 2),
      workers: [worker(1, { status: "blocked" })]
    })
    const run = scene.plan(["#1", "#2", "--json"])
    assert.equal(run.status, 10, run.stderr)
    const next = JSON.stringify(run.json().next)
    assert.match(next, /dw-sdlc worker start/)
    assert.doesNotMatch(next, /hc read|worker-1-piece-1 \(t11\)/)
  })

  it("on park, when the queue waits behind a ticket whose Worker parked", () => {
    const scene = delegation({
      issues: [{ number: 1 }, { number: 2, blockedBy: [{ number: 1 }] }],
      workers: [worker(1, { status: "idle", verdict: "park" })]
    })
    const run = scene.plan(["#1", "#2", "--json"])
    assert.equal(run.status, 30, run.stderr)
    assert.deepEqual(run.json().next, [{ by: "agent", do: "worker-1-piece-1 (t11): read the Recap it sent" }])
  })

  it("in the plain answer too, each step marked agent", () => {
    const scene = delegation({ issues: issues(1), workers: [worker(1, { status: "blocked" })] })
    const run = scene.plan(["#1"])
    assert.equal(run.status, 20, run.stderr)
    assert.ok(
      run.stdout
        .trimEnd()
        .endsWith(
          "wait: 1 of 3 Workers in flight — agent: hc read t11 --lines 40 — agent: worker-1-piece-1 (t11): tell the dev what it asks; never answer the dialog"
        ),
      run.stdout
    )
  })
})
