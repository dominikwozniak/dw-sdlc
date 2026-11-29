// `dw-sdlc worker resume` spawned with the fake hc first on PATH: a Worker whose last Recap was done or park
// loses its verdict label, read back through hc get; every other terminal and verdict is left as it is.

import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { repo, runBin } from "../harness.ts"
import { fakeHerdr, type Reply, terminal } from "../hc-harness.ts"

const VERDICT = "dw-sdlc.verdict"

/** `worker resume` in terminal `t5`, whose labels are `labels`, `hc label` answering `label`. */
function resume(labels: Record<string, string>, label: Reply = {}) {
  const herdr = fakeHerdr({ hc: { "get t5": terminal("t5", { status: "working", labels }), label } }, "t5")
  const run = runBin(["worker", "resume"], repo(), herdr.env)
  const after = runBin(["worker", "resume"], repo(), herdr.env)
  return { ...run, hc: herdr.hcCalls(), again: after }
}

describe("dw-sdlc worker resume", () => {
  it("removes the label of a Worker that reported done or park, and says its next report sets it again", () => {
    for (const verdict of ["done", "park"]) {
      const run = resume({ role: "worker", [VERDICT]: verdict })
      assert.equal(run.status, 0, run.stderr)
      assert.deepEqual(run.hc.slice(0, 2), [
        ["get", "t5", "--json"],
        ["label", "t5", `${VERDICT}=`]
      ])
      assert.match(run.stdout, new RegExp(`^${VERDICT}=${verdict} cleared: this Worker is in flight again`))
      assert.match(run.stdout, /worker report/)
      assert.deepEqual(run.hc.slice(2), [["get", "t5", "--json"]], "the second call reads no verdict and sets none")
      assert.equal(run.again.stdout, "")
    }
  })

  it("leaves a Worker with no verdict, or one of act or wait, as it is", () => {
    for (const labels of [
      { role: "worker" },
      { role: "worker", [VERDICT]: "wait" },
      { role: "worker", [VERDICT]: "act" }
    ]) {
      const run = resume(labels)
      assert.equal(run.status, 0, run.stderr)
      assert.equal(run.stdout, "")
      assert.ok(
        run.hc.every(([verb]) => verb === "get"),
        JSON.stringify(labels)
      )
    }
  })

  it("never touches a terminal that does not carry role=worker", () => {
    for (const labels of [{ role: "lead", [VERDICT]: "done" }, { [VERDICT]: "park" }]) {
      const run = resume(labels)
      assert.equal(run.status, 0, run.stderr)
      assert.equal(run.stdout, "")
      assert.ok(
        run.hc.every(([verb]) => verb === "get"),
        JSON.stringify(labels)
      )
    }
  })

  it("does nothing for a terminal herdr no longer has", () => {
    const herdr = fakeHerdr({ hc: { get: { exit: 3, stderr: "hc: no terminal t5\n" } } }, "t5")
    const run = runBin(["worker", "resume"], repo(), herdr.env)
    assert.equal(run.status, 0, run.stderr)
    assert.equal(run.stdout, "")
    assert.deepEqual(herdr.hcCalls(), [["get", "t5", "--json"]])
  })

  it("exits 1 and says the label stays when hc label refuses", () => {
    const run = resume({ role: "worker", [VERDICT]: "done" }, { exit: 1, stderr: "hc: refused\n" })
    assert.equal(run.status, 1)
    assert.match(run.stderr, new RegExp(`${VERDICT}=done stays`))
    assert.match(run.stderr, new RegExp(`hc label t5 ${VERDICT}=`))
  })

  it("cannot run outside herdr", () => {
    const run = runBin(["worker", "resume"], repo(), { HC_TERMINAL_ID: "" })
    assert.equal(run.status, 2)
    assert.match(run.stderr, /outside herdr/)
  })
})
