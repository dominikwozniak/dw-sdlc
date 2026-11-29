// What worker-resume.sh does on a message, fed the UserPromptSubmit payload with the fake hc first on PATH: a
// Worker's done or park verdict is removed and the session told, every other terminal is left alone, and the
// hook exits 0 whatever happens, since exit 2 would reject the message.

import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { fakeHerdr, type Reply, terminal } from "../../dw-sdlc/test/hc-harness.ts"
import { runHook, scratch, type Verdict } from "../harness.ts"

const PAYLOAD = { hook_event_name: "UserPromptSubmit", prompt: "one more round, please" }
const VERDICT = "dw-sdlc.verdict"

/** The hook in terminal `t5`, whose labels are `labels`; the `hc` calls it made and what `hc get` reads after. */
function onMessage(labels: Record<string, string>, label: Reply = {}): Verdict & { hc: string[][]; after: Verdict } {
  const herdr = fakeHerdr({ hc: { get: terminal("t5", { labels }), label } }, "t5")
  const run = runHook("worker-resume", PAYLOAD, { cwd: scratch("worker-resume"), env: herdr.env })
  const calls = herdr.hcCalls()
  const after = runHook("worker-resume", PAYLOAD, { cwd: scratch("worker-resume"), env: herdr.env })
  return { ...run, hc: calls, after }
}

describe("worker-resume.sh", () => {
  it("removes a Worker's done or park verdict and tells the session its next report sets it again", () => {
    for (const verdict of ["done", "park"]) {
      const run = onMessage({ role: "worker", [VERDICT]: verdict })
      assert.equal(run.status, 0, run.stderr)
      assert.deepEqual(run.hc, [
        ["get", "t5", "--json"],
        ["label", "t5", `${VERDICT}=`]
      ])
      assert.match(run.stdout, new RegExp(`^${VERDICT}=${verdict} cleared: this Worker is in flight again`))
      assert.deepEqual(run.after, { status: 0, stdout: "", stderr: "" }, "the next message finds nothing to clear")
    }
  })

  it("leaves a Worker with no ended verdict, a Lead and a plain terminal alone, and prints nothing", () => {
    const cases = [
      { role: "worker" },
      { role: "worker", [VERDICT]: "wait" },
      { role: "lead", [VERDICT]: "done" },
      { [VERDICT]: "park" }
    ]
    for (const labels of cases) {
      const run = onMessage(labels)
      assert.deepEqual([run.status, run.stdout], [0, ""], JSON.stringify(labels))
      assert.deepEqual(run.hc, [["get", "t5", "--json"]], JSON.stringify(labels))
    }
  })

  it("runs nothing outside herdr", () => {
    const herdr = fakeHerdr({ hc: {} }, "")
    const run = runHook("worker-resume", PAYLOAD, { cwd: scratch("worker-resume"), env: herdr.env })
    assert.deepEqual(run, { status: 0, stdout: "", stderr: "" })
    assert.deepEqual(herdr.hcCalls(), [])
  })

  it("exits 0 and tells the session the label stays when hc label refuses", () => {
    const run = onMessage({ role: "worker", [VERDICT]: "done" }, { exit: 1, stderr: "hc: refused\n" })
    assert.equal(run.status, 0)
    assert.match(run.stdout, new RegExp(`${VERDICT}=done stays`))
  })

  it("exits 0 and passes hc's failure on when hc cannot read the terminal", () => {
    const failing = fakeHerdr({ hc: { get: { exit: 1, stderr: "hc: server down\n" } } }, "t5")
    const failed = runHook("worker-resume", PAYLOAD, { cwd: scratch("worker-resume"), env: failing.env })
    assert.equal(failed.status, 0)
    assert.match(failed.stdout, /hc get t5 failed/)
  })
})
