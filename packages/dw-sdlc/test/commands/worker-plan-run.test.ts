// `dw-sdlc worker plan` spawned with a fake gh and a fake hc first on PATH: the starts it asks for, the labels it
// keeps on the Lead's terminal, each status with its exit code, the plain answer and the refusals.

import assert from "node:assert/strict"
import { join } from "node:path"
import { describe, it } from "node:test"

import { commit, git, runBin, scratch, write } from "../harness.ts"
import { briefIn, delegation, LEAD, type Issue, type Planned, type Worker } from "../plan-harness.ts"

const issues = (...numbers: number[]): Issue[] => numbers.map((number) => ({ number, title: `Piece ${number}` }))

/** A Worker of the Lead on `ticket`. */
const worker = (n: number, ticket: string, over: Partial<Worker> = {}): Worker => ({
  address: `t${n + 10}`,
  name: `worker-${n}-piece-${n}`,
  ticket,
  ...over
})

const nextOf = (run: Planned): unknown[] => run.json().next as unknown[]
const startOf = (n: number, extra = ""): string =>
  `dw-sdlc worker start --brief BRIEFS/worker-${n}-piece-${n}.md --name worker-${n}-piece-${n} --ticket '#${n}'${extra} --json`

/** The next steps with the folder of the Briefs spelled out. */
const steps = (run: Planned, tmp: string): unknown[] =>
  JSON.parse(JSON.stringify(nextOf(run)).replaceAll(tmp, "BRIEFS"))

const PLAN_AGAIN = { by: "agent", run: "dw-sdlc worker plan --json" }
const briefStep = (n: number) => ({
  by: "agent",
  do: `write the Brief for #${n} to BRIEFS/worker-${n}-piece-${n}.md`
})

describe("dw-sdlc worker plan: the starts", () => {
  it("with no Worker of this Lead yet, hands over one start, then the plan again", () => {
    const scene = delegation({ issues: issues(12, 13) })
    const run = scene.plan(["#12", "#13", "--json"])
    assert.equal(run.status, 10, run.stderr)
    assert.equal(run.json().status, "act")
    assert.deepEqual(steps(run, scene.tmp), [
      { by: "agent", do: "route by templates/brief.md#model-and-effort" },
      briefStep(12),
      { by: "agent", run: startOf(12) },
      PLAN_AGAIN
    ])
  })

  it("leaves out the routing step when the dev's word sets both halves, and the Brief step for a Brief that exists", () => {
    const scene = delegation({ issues: issues(12) })
    write(briefIn(scene.tmp, "worker-12-piece-12"), "Goal: x\n")
    const run = scene.plan(["#12:opus/medium", "--json"])
    assert.deepEqual(steps(run, scene.tmp), [{ by: "agent", run: startOf(12) }, PLAN_AGAIN])
  })

  it("after a first start, hands over every ready start within the limit of three, and the Brief step only for a missing Brief", () => {
    const scene = delegation({
      issues: issues(1, 2, 3, 4, 5),
      workers: [worker(1, "#1", { verdict: "done" })]
    })
    write(briefIn(scene.tmp, "worker-3-piece-3"), "Goal: x\n")
    const run = scene.plan(["#1", "#2", "#3", "#4", "#5", "--json"])
    assert.equal(run.status, 10, run.stderr)
    assert.deepEqual(steps(run, scene.tmp), [
      { by: "agent", do: "route by templates/brief.md#model-and-effort" },
      briefStep(2),
      { by: "agent", run: startOf(2) },
      { by: "agent", run: startOf(3) },
      briefStep(4),
      { by: "agent", run: startOf(4) }
    ])
  })

  it("counts the Workers in flight against the limit and not the ones that ended", () => {
    const scene = delegation({
      issues: issues(1, 2, 3, 4, 5),
      workers: [
        worker(1, "#1", { verdict: "done" }),
        worker(2, "#2", { status: "idle" }),
        worker(3, "#3", { verdict: "wait" })
      ]
    })
    const run = scene.plan(["#1", "#2", "#3", "#4", "#5", "--json"])
    assert.equal(run.json().details.inFlight, 2)
    assert.deepEqual(
      steps(run, scene.tmp).filter((step) => "run" in (step as object)),
      [{ by: "agent", run: startOf(4) }]
    )
  })

  it("carries --max-workers <n> on each start once the label sets the limit, and starts up to it", () => {
    const scene = delegation({
      issues: issues(1, 2, 3, 4, 5),
      workers: [worker(1, "#1")],
      labels: { "dw-sdlc.tickets": "#1,#2,#3,#4,#5", "dw-sdlc.max-workers": "4" }
    })
    const run = scene.plan(["--json"])
    const runs = steps(run, scene.tmp).filter((step) => "run" in (step as object))
    assert.deepEqual(
      runs,
      [startOf(2, " --max-workers 4"), startOf(3, " --max-workers 4"), startOf(4, " --max-workers 4")].map((line) => ({
        by: "agent",
        run: line
      }))
    )
  })

  it("starts a ticket by its file for a Brief file that exists, with the ticket the path", () => {
    const scene = delegation({})
    const brief = briefIn(scene.tmp, "worker-split-a")
    write(brief, "Goal: a piece\n")
    const run = scene.plan([brief, "--json"])
    assert.deepEqual(steps(run, scene.tmp), [
      {
        by: "agent",
        run: `dw-sdlc worker start --brief BRIEFS/worker-split-a.md --name worker-split-a --ticket BRIEFS/worker-split-a.md --json`
      },
      PLAN_AGAIN
    ])
  })
})

describe("dw-sdlc worker plan: the labels on the Lead's terminal", () => {
  it("sets dw-sdlc.tickets on the first plan, with the dev's word in it", () => {
    const scene = delegation({ issues: issues(12, 13) })
    scene.plan(["#12", "#13:opus/medium", "--json"])
    assert.deepEqual(scene.labelCalls(), [["label", LEAD, "dw-sdlc.tickets=#12,#13:opus/medium"]])
  })

  it("reads them back on a bare plan and writes nothing", () => {
    const scene = delegation({
      issues: issues(12, 13),
      labels: { "dw-sdlc.tickets": "#12,#13:opus/medium" }
    })
    const run = scene.plan(["--json"])
    assert.equal(run.status, 10, run.stderr)
    assert.equal(run.json().tickets.length, 2)
    assert.equal(run.json().tickets[1].model, "opus")
    assert.deepEqual(scene.labelCalls(), [])
  })

  it("adds a ticket with worker plan #30 and keeps the others", () => {
    const scene = delegation({ issues: issues(12, 30), labels: { "dw-sdlc.tickets": "#12" } })
    const run = scene.plan(["#30", "--json"])
    assert.deepEqual(scene.labelCalls(), [["label", LEAD, "dw-sdlc.tickets=#12,#30"]])
    assert.deepEqual(
      run.json().tickets.map((ticket: { source: string }) => ticket.source),
      ["#12", "#30"]
    )
  })

  it("keeps a word with no ticket and a file path in the label", () => {
    const scene = delegation({ issues: issues(12) }, { "spec.md": "# spec\n" })
    scene.plan(["#12", "opus", `${scene.root}/spec.md`, "--json"])
    assert.deepEqual(scene.labelCalls(), [["label", LEAD, `dw-sdlc.tickets=#12,opus,${scene.root}/spec.md`]])
  })

  it("stores --max-workers as dw-sdlc.max-workers, and a bare plan reads it", () => {
    const scene = delegation({ issues: issues(12) })
    const set = scene.plan(["#12", "--max-workers", "5", "--json"])
    assert.deepEqual(scene.labelCalls(), [
      ["label", LEAD, "dw-sdlc.tickets=#12"],
      ["label", LEAD, "dw-sdlc.max-workers=5"]
    ])
    assert.equal(set.json().details.maxWorkers, 5)
    const read = scene.plan(["--json"])
    assert.equal(read.json().details.maxWorkers, 5)
    assert.equal(scene.labelCalls().length, 2)
    assert.match(JSON.stringify(nextOf(read)), /--max-workers 5/)
  })

  it("answers the same on a second call with nothing changed", () => {
    const scene = delegation({ issues: issues(12, 13) })
    const first = scene.plan(["#12", "#13", "--json"])
    const second = scene.plan(["--json"])
    assert.equal(second.stdout, first.stdout)
    assert.equal(second.status, first.status)
    assert.equal(scene.labelCalls().length, 1)
  })

  it("stops when there are no tickets, and when the max is no whole number", () => {
    const none = delegation({}).plan(["--json"])
    assert.equal(none.status, 2)
    assert.match(none.stderr, /no tickets/)
    const wordOnly = delegation({})
    const word = wordOnly.plan(["opus", "--json"])
    assert.equal(word.status, 2)
    assert.match(word.stdout, /no tickets/)
    assert.deepEqual(wordOnly.labelCalls(), [])
    const bad = delegation({ issues: issues(12) }).plan(["#12", "--max-workers", "0"])
    assert.equal(bad.status, 2)
    assert.match(bad.stderr, /--max-workers takes a whole number from 1/)
  })

  it("stops when hc refuses to set a label", () => {
    const scene = delegation({ issues: issues(12), label: { exit: 1, stderr: "hc: refused\n" } })
    const run = scene.plan(["#12"])
    assert.equal(run.status, 2)
    assert.match(run.stderr, /hc label t1 failed: hc: refused/)
  })
})

describe("dw-sdlc worker plan: the status", () => {
  it("is wait, exit 20, with no next, while Workers are in flight and nothing starts", () => {
    const scene = delegation({ issues: issues(1, 2), workers: [worker(1, "#1")] })
    const run = scene.plan(["#1", "#2", "--max-workers", "1", "--json"])
    assert.equal(run.status, 20, run.stderr)
    assert.equal(run.json().status, "wait")
    assert.deepEqual(nextOf(run), [])
    assert.equal(run.json().tickets[0].state, "started")
    assert.equal(run.json().tickets[0].address, "t11")
  })

  it("is park, exit 30, when nothing is in flight and a ticket waits behind an open one whose Worker parked", () => {
    const scene = delegation({
      issues: [{ number: 1 }, { number: 2, blockedBy: [{ number: 1 }] }],
      workers: [worker(1, "#1", { verdict: "park" })]
    })
    const run = scene.plan(["#1", "#2", "--json"])
    assert.equal(run.status, 30, run.stderr)
    assert.equal(run.json().status, "park")
    assert.deepEqual(
      run.json().tickets.map((ticket: { state: string }) => ticket.state),
      ["started", "queued behind #1"]
    )
    assert.deepEqual(nextOf(run), [])
  })

  it("is park when every ticket is skipped, since nothing ever started", () => {
    const run = delegation({ issues: [{ number: 1, labels: ["needs-info"] }] }).plan(["#1", "--json"])
    assert.equal(run.status, 30)
  })

  it("is done, exit 0, when every ticket ended and the queue is empty, and ends on the reads, the combined Recap and the Sweep", () => {
    const scene = delegation({
      issues: [
        { number: 1, state: "CLOSED" },
        { number: 2, state: "CLOSED" },
        { number: 3, state: "CLOSED" }
      ],
      workers: [
        worker(1, "#1", { status: "done", verdict: "done" }),
        worker(2, "#2", { state: "finished", verdict: "park" }),
        worker(3, "#3", { state: "finished" })
      ]
    })
    const run = scene.plan(["#1", "#2", "#3", "--json"])
    assert.equal(run.status, 0, run.stderr)
    assert.equal(run.json().status, "done")
    assert.deepEqual(nextOf(run), [
      { by: "agent", do: "worker-1-piece-1 (t11): read the Recap it sent" },
      { by: "agent", run: "hc read t13 --lines 40" },
      { by: "agent", do: "worker-3-piece-3 (t13): tell the dev" },
      { by: "agent", do: "give the combined Recap from dw-sdlc recap --json" },
      { by: "dev", run: "/sdlc-sweep" }
    ])
  })

  it("is act only when next holds a start: a ready ticket past the limit is wait", () => {
    const scene = delegation({
      issues: issues(1, 2, 3, 4),
      workers: [worker(1, "#1"), worker(2, "#2"), worker(3, "#3")]
    })
    const run = scene.plan(["#1", "#2", "#3", "#4", "--json"])
    assert.equal(run.status, 20)
    assert.equal(run.json().tickets[3].state, "ready")
  })
})

describe("dw-sdlc worker plan: the plain answer", () => {
  it("lists the tickets and ends with the steps of next, each marked agent or dev", () => {
    const scene = delegation({
      issues: [
        { number: 12, title: "Do the thing" },
        { number: 13, state: "CLOSED" }
      ]
    })
    const run = scene.plan(["#12", "#13"])
    assert.equal(run.status, 10, run.stderr)
    const [head, ...rest] = run.stdout.trimEnd().split("\n")
    assert.match(head ?? "", /^TICKET\s+NAME\s+STATE/)
    assert.match(rest[0] ?? "", /^#12\s+worker-12-do-the-thing\s+ready/)
    assert.match(rest[1] ?? "", /^#13\s+worker-13-\S+\s+skipped: closed/)
    const last = rest.at(-1) ?? ""
    assert.match(last, /^act: /)
    assert.ok(
      last.endsWith(
        ` — agent: route by templates/brief.md#model-and-effort — agent: write the Brief for #12 to ${briefIn(scene.tmp, "worker-12-do-the-thing")} — agent: dw-sdlc worker start --brief ${briefIn(scene.tmp, "worker-12-do-the-thing")} --name worker-12-do-the-thing --ticket '#12' --json — agent: dw-sdlc worker plan --json`
      ),
      last
    )
  })
})

describe("dw-sdlc worker plan: the refusals", () => {
  it("exits 2 outside herdr, with { error, remedy, performed } under --json", () => {
    const scene = delegation({ issues: issues(12) })
    const run = scene.plan(["#12", "--json"], { HC_TERMINAL_ID: "" })
    assert.equal(run.status, 2)
    assert.match(run.json().error, /outside herdr/)
    assert.deepEqual(Object.keys(run.json()).toSorted(), ["error", "performed", "remedy"])
    assert.deepEqual(scene.ghCalls(), [])
  })

  it("exits 2 in a Worker, before it reads GitHub", () => {
    const scene = delegation({ issues: issues(12), workers: [worker(1, "#1")] })
    // The caller `t11` is a Worker: its terminal carries role=worker.
    const run = scene.plan(["#12"], { HC_TERMINAL_ID: "t11" })
    assert.equal(run.status, 2)
    assert.match(run.stderr, /in a Worker, t11/)
    assert.deepEqual(scene.ghCalls(), [])
  })

  it("exits 2 in a linked worktree", () => {
    const scene = delegation({ issues: issues(12) })
    write(join(scene.root, "README.md"), "x\n")
    git(scene.root, "add", "README.md")
    commit(scene.root, "-m", "init")
    const linked = join(scratch("linked"), "wt")
    git(scene.root, "worktree", "add", "-q", linked, "-b", "feature")
    const run = runBin(["worker", "plan", "#12", "--json"], linked, scene.env())
    assert.equal(run.status, 2)
    assert.match(run.stderr, /in a linked worktree/)
    assert.deepEqual(scene.ghCalls(), [])
  })
})

describe("dw-sdlc worker plan --help", () => {
  it("states the arguments, --max-workers, the labels, the answer, the statuses and the exit codes", () => {
    const text = delegation().plan(["--help"]).stdout
    for (const words of [
      "Usage: dw-sdlc worker plan [<ticket>...]",
      "--max-workers",
      "dw-sdlc.tickets",
      "dw-sdlc.max-workers",
      "dw-sdlc.ticket",
      "{ status, tickets, details, next }",
      "act when next holds a start",
      "wait when Workers are in flight",
      "park when nothing",
      "done when every ticket",
      "at wait, park and done, never at act, the steps for each Worker",
      "blocked: hc read <address> --lines 40",
      "error, or finished before a verdict of done or park",
      "read the Recap it sent",
      "its turn ended with the verdict wait: no step",
      "its turn ended with no report",
      "Exit 0 done, 10 act, 20 wait, 30 park, 2"
    ]) {
      assert.ok(text.includes(words), `--help lacks ${JSON.stringify(words)}`)
    }
  })
})
