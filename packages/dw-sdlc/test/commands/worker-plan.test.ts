// `dw-sdlc worker plan` spawned with a fake gh and a fake hc first on PATH: what the plan makes of the tickets
// it is given: reads, sub-issues, files, skips, order, the dev's word, names and each ticket's state.

import assert from "node:assert/strict"
import { join } from "node:path"
import { describe, it } from "node:test"

import { write } from "../harness.ts"
import { delegation, type Issue, type Planned } from "../plan-harness.ts"

const READ = "number,title,state,labels,subIssues,blockedBy"

/** Each ticket of the plan as `source state`, in the plan's order. */
const states = (run: Planned): string[] =>
  (run.json().tickets as { source: string; state: string }[]).map(({ source, state }) => `${source} ${state}`)

/** The ticket `source` of the plan. */
function ticketOf(run: Planned, source: string): Record<string, unknown> {
  const found = (run.json().tickets as Record<string, unknown>[]).find((ticket) => ticket.source === source)
  assert.ok(found, `no ticket ${source} in ${run.stdout}`)
  return found
}

const issues = (...numbers: number[]): Issue[] => numbers.map((number) => ({ number }))

describe("dw-sdlc worker plan: the tickets", () => {
  it("reads each issue with one gh call, in the order it is given", () => {
    const scene = delegation({ issues: issues(12, 13) })
    const run = scene.plan(["#12", "#13", "--json"])
    assert.equal(run.status, 10, run.stderr)
    assert.deepEqual(scene.ghCalls(), [
      ["issue", "view", "12", "--json", READ],
      ["issue", "view", "13", "--json", READ]
    ])
    assert.deepEqual(states(run), ["#12 ready", "#13 ready"])
  })

  it("turns an issue with open sub-issues into those sub-issues, read the same way, and leaves a closed one out", () => {
    const scene = delegation({
      issues: [
        { number: 20, subs: [{ number: 21 }, { number: 22, state: "CLOSED" }, { number: 23 }] },
        { number: 21, title: "First piece" },
        { number: 23, title: "Third piece" }
      ]
    })
    const run = scene.plan(["#20", "--json"])
    assert.deepEqual(states(run), ["#21 ready", "#23 ready"])
    assert.deepEqual(
      scene.ghCalls().map((call) => call[2]),
      ["20", "21", "23"]
    )
  })

  it("keeps an issue whose sub-issues are all closed as one ticket", () => {
    const run = delegation({ issues: [{ number: 20, subs: [{ number: 21, state: "CLOSED" }] }] }).plan([
      "#20",
      "--json"
    ])
    assert.deepEqual(states(run), ["#20 ready"])
  })

  it("takes a spec file or a Brief file as one ticket with no gh read", () => {
    const scene = delegation({}, { "spec.md": "# spec\n" })
    const spec = join(scene.root, "spec.md")
    const brief = join(scene.tmp, "worker-split-a.md")
    write(brief, "Goal: a piece\n")
    const run = scene.plan([spec, brief, "--json"])
    assert.equal(run.status, 10, run.stderr)
    assert.deepEqual(scene.ghCalls(), [])
    assert.deepEqual(states(run), [`${spec} ready`, `${brief} ready`])
    assert.equal(ticketOf(run, spec).name, "worker-spec")
    assert.equal(ticketOf(run, brief).name, "worker-split-a")
  })

  it("takes the path of a Brief that does not exist yet as one ticket", () => {
    const scene = delegation({})
    const brief = join(scene.tmp, "worker-later.md")
    const run = scene.plan([brief, "--json"])
    assert.equal(run.status, 10, run.stderr)
    assert.deepEqual(states(run), [`${brief} ready`])
    assert.equal(ticketOf(run, brief).name, "worker-later")
  })

  it("refuses a key of another tracker and sets no label", () => {
    const scene = delegation({})
    const run = scene.plan(["VER-2681", "--json"])
    assert.equal(run.status, 2)
    assert.match(run.stdout, /VER-2681.*another tracker/)
    assert.deepEqual(scene.labelCalls(), [])
  })

  it("stops with a remedy when gh cannot read an issue", () => {
    const scene = delegation({ gh: { "issue view": { exit: 1, stderr: "gh: Could not resolve to an issue\n" } } })
    const run = scene.plan(["#12"])
    assert.equal(run.status, 2)
    assert.match(run.stderr, /gh cannot read issue #12: Could not resolve to an issue/)
  })
})

describe("dw-sdlc worker plan: skips and order", () => {
  it("skips a closed ticket and one labelled ready-for-human or needs-info, each with its reason", () => {
    const run = delegation({
      issues: [
        { number: 1, state: "CLOSED" },
        { number: 2, labels: ["ready-for-human"] },
        { number: 3, labels: ["bug", "needs-info"] },
        { number: 4 }
      ]
    }).plan(["#1", "#2", "#3", "#4", "--json"])
    assert.deepEqual(states(run), ["#1 skipped", "#2 skipped", "#3 skipped", "#4 ready"])
    assert.equal(ticketOf(run, "#1").reason, "closed")
    assert.equal(ticketOf(run, "#2").reason, "labelled ready-for-human")
    assert.equal(ticketOf(run, "#3").reason, "labelled needs-info")
    assert.equal(ticketOf(run, "#4").reason, undefined)
  })

  it("skips a ticket blocked by an open issue outside the set, and not one blocked by a closed issue", () => {
    const run = delegation({
      issues: [
        { number: 5, blockedBy: [{ number: 90 }] },
        { number: 6, blockedBy: [{ number: 91, state: "CLOSED" }] }
      ]
    }).plan(["#5", "#6", "--json"])
    assert.deepEqual(states(run), ["#5 skipped", "#6 ready"])
    assert.equal(ticketOf(run, "#5").reason, "blocked by #90, open and outside the set")
  })

  it("queues a ticket behind an open ticket of the set that is skipped itself, and parks", () => {
    const run = delegation({
      issues: [
        { number: 7, labels: ["needs-info"] },
        { number: 8, blockedBy: [{ number: 7 }] },
        { number: 9, blockedBy: [{ number: 8 }] }
      ]
    }).plan(["#7", "#8", "#9", "--json"])
    assert.deepEqual(states(run), ["#7 skipped", "#8 queued behind #7", "#9 queued behind #8"])
    assert.equal(run.status, 30)
  })

  it("orders the tickets by blockedBy within the set and queues one behind its open blocker", () => {
    const run = delegation({
      issues: [
        { number: 10, blockedBy: [{ number: 11 }] },
        { number: 11, blockedBy: [{ number: 12 }] },
        { number: 12 },
        { number: 13 }
      ]
    }).plan(["#10", "#11", "#12", "#13", "--json"])
    assert.deepEqual(states(run), ["#12 ready", "#11 queued behind #12", "#10 queued behind #11", "#13 ready"])
  })

  it("starts a ticket whose blocker in the set is closed", () => {
    const run = delegation({
      issues: [
        { number: 10, blockedBy: [{ number: 11, state: "CLOSED" }] },
        { number: 11, state: "CLOSED" }
      ]
    }).plan(["#10", "#11", "--json"])
    assert.deepEqual(states(run), ["#11 skipped", "#10 ready"])
  })
})

/** The plan of #13 and #14 under the dev's `words`. */
const run = (...words: string[]) => delegation({ issues: issues(13, 14) }).plan([...words, "--json"])

describe("dw-sdlc worker plan: the dev's word", () => {
  it("sets a ticket's model and effort only where the word sets them, else null", () => {
    const planned = run("#13:opus/medium", "#14")
    assert.deepEqual([ticketOf(planned, "#13").model, ticketOf(planned, "#13").effort], ["opus", "medium"])
    assert.deepEqual([ticketOf(planned, "#14").model, ticketOf(planned, "#14").effort], [null, null])
  })

  it("reads #13:opus as a model alone and #13:/medium as an effort alone", () => {
    const planned = run("#13:opus", "#14:/medium")
    assert.deepEqual([ticketOf(planned, "#13").model, ticketOf(planned, "#13").effort], ["opus", null])
    assert.deepEqual([ticketOf(planned, "#14").model, ticketOf(planned, "#14").effort], [null, "medium"])
  })

  it("applies a word with no ticket to every ticket, and the word after a ticket wins, half by half", () => {
    const planned = run("#13:/high", "#14", "opus/medium")
    assert.deepEqual([ticketOf(planned, "#13").model, ticketOf(planned, "#13").effort], ["opus", "high"])
    assert.deepEqual([ticketOf(planned, "#14").model, ticketOf(planned, "#14").effort], ["opus", "medium"])
  })

  it("reads a single word with no ticket as an effort when it names one, else as a model", () => {
    const planned = run("#13", "#14", "xhigh")
    assert.deepEqual([ticketOf(planned, "#13").model, ticketOf(planned, "#13").effort], [null, "xhigh"])
    const model = run("#13", "#14", "opus")
    assert.deepEqual([ticketOf(model, "#14").model, ticketOf(model, "#14").effort], ["opus", null])
  })

  it("hands the sub-issues of a ticket the word given to their parent", () => {
    const planned = delegation({
      issues: [{ number: 20, subs: [{ number: 21 }] }, { number: 21 }]
    }).plan(["#20:opus", "--json"])
    assert.equal(ticketOf(planned, "#21").model, "opus")
  })

  it("refuses a word that is no model or no effort, with usage", () => {
    const planned = delegation({ issues: issues(13) }).plan(["#13:opus/fast"])
    assert.equal(planned.status, 2)
    assert.match(planned.stderr, /effort/)
    assert.match(planned.stderr, /Usage: dw-sdlc worker plan/)
  })

  it("carries config's worker.model, worker.effort and gate.command in details", () => {
    const planned = delegation(
      { issues: issues(13) },
      { ".ai/agentic.config.json": { worker: { model: "opus", effort: "max" }, gate: { command: "pnpm check" } } }
    ).plan(["#13", "--json"])
    const { details } = planned.json()
    assert.equal(details.worker.model, "opus")
    assert.equal(details.worker.effort, "max")
    assert.equal(details.gate.command, "pnpm check")
  })

  it("falls back to the CLI's defaults and a null gate command when the repository has no config", () => {
    const { details } = delegation({ issues: issues(13) })
      .plan(["#13", "--json"])
      .json()
    assert.deepEqual(details.worker, { model: "sonnet", effort: "medium" })
    assert.equal(details.gate.command, null)
  })
})

describe("dw-sdlc worker plan: names", () => {
  it("names a Worker worker-<n>-<slug> from the first words of the title, and its Brief $TMPDIR/<name>.md", () => {
    const scene = delegation({
      issues: [{ number: 587, title: "worker plan reads the Delegation from GitHub and herdr" }]
    })
    const ticket = ticketOf(scene.plan(["#587", "--json"]), "#587")
    assert.equal(ticket.name, "worker-587-worker-plan-reads")
    assert.equal(ticket.brief, join(scene.tmp, "worker-587-worker-plan-reads.md"))
    assert.equal(ticket.title, "worker plan reads the Delegation from GitHub and herdr")
  })
})
