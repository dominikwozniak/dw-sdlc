// The fake hc and herdr-app the Worker commands' tests put first on PATH: replies served in order or
// repeated, a call past the last reply or with no scenario failing loudly, every call logged per tool, and
// the labels an `hc label` sets or removes reported by a later `hc get` of that terminal.

import assert from "node:assert/strict"
import { existsSync } from "node:fs"
import { join } from "node:path"
import { describe, it } from "node:test"

import { runCommand, scratch } from "./harness.ts"
import { fakeHerdr, terminal } from "./hc-harness.ts"

describe("the fake hc", () => {
  it("serves a list in order, repeats a lone reply, prefers a two-word key, and logs each call per tool", () => {
    const herdr = fakeHerdr({
      hc: {
        "send t2": [{ exit: 9, stderr: "blocked\n" }, { stdout: "sent" }],
        send: { stdout: "any send" },
        ls: { stdout: "listed" }
      },
      "herdr-app": { "do tab.rename": { stdout: "renamed" } }
    })
    const cwd = scratch("fake-hc")
    const call = (tool: string, ...args: string[]) => runCommand(tool, args, cwd, herdr.env)
    assert.deepEqual(call("hc", "send", "t2", "hello"), { status: 9, stdout: "", stderr: "blocked\n" })
    assert.deepEqual(call("hc", "send", "t3", "hello"), { status: 0, stdout: "any send", stderr: "" })
    assert.deepEqual(call("hc", "send", "t2", "hello"), { status: 0, stdout: "sent", stderr: "" })
    assert.equal(call("hc", "send", "t2", "hello").status, 99, "a call past the last reply fails loudly")
    assert.equal(call("hc", "ls").stdout, "listed")
    assert.equal(call("hc", "ls").stdout, "listed")
    assert.equal(call("hc", "kill", "t2").status, 99, "a call the scenario does not name fails loudly")
    assert.equal(call("herdr-app", "do", "tab.rename", "--id", "tb1").stdout, "renamed")
    assert.deepEqual(
      herdr.hcCalls().map((args) => args.slice(0, 2)),
      [["send", "t2"], ["send", "t3"], ["send", "t2"], ["send", "t2"], ["ls"], ["ls"], ["kill", "t2"]]
    )
    assert.deepEqual(herdr.appCalls(), [["do", "tab.rename", "--id", "tb1"]])
  })

  it("runs a reply's command before it answers, and fails loudly when the command fails", () => {
    const cwd = scratch("fake-hc-run")
    const mark = join(cwd, "ran")
    const herdr = fakeHerdr({
      hc: { kill: [{ run: ["touch", mark], stdout: "killed" }, { run: ["false"] }] }
    })
    assert.deepEqual(runCommand("hc", ["kill", "t2"], cwd, herdr.env), { status: 0, stdout: "killed", stderr: "" })
    assert.ok(existsSync(mark))
    const failed = runCommand("hc", ["kill", "t2"], cwd, herdr.env)
    assert.equal(failed.status, 99)
    assert.match(failed.stderr, /fake hc: false failed/)
  })

  it("reports the labels hc label set or removed in a later hc get of that terminal, and of no other", () => {
    const herdr = fakeHerdr({
      hc: {
        get: terminal("t0", { labels: { role: "worker", "dw-sdlc.verdict": "done" } }),
        label: [{}, { exit: 1, stderr: "refused\n" }]
      }
    })
    const cwd = scratch("fake-hc-labels")
    const labels = (address: string): unknown =>
      (JSON.parse(runCommand("hc", ["get", address, "--json"], cwd, herdr.env).stdout) as { labels: unknown }).labels
    assert.equal(runCommand("hc", ["label", "t2", "dw-sdlc.verdict=", "dw-sdlc.ticket=#9"], cwd, herdr.env).status, 0)
    assert.deepEqual(labels("t2"), { role: "worker", "dw-sdlc.ticket": "#9" })
    assert.deepEqual(labels("t3"), { role: "worker", "dw-sdlc.verdict": "done" })
    assert.equal(runCommand("hc", ["label", "t2", "role="], cwd, herdr.env).status, 1)
    assert.deepEqual(labels("t2"), { role: "worker", "dw-sdlc.ticket": "#9" }, "a refused label changes nothing")
  })
})
