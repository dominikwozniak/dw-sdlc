// `dw-sdlc lead start` spawned with a fake hc, herdr-app and gh first on PATH: the name from the first ticket,
// the exact `hc run` call, the tab rename, the read-back of the first message, and the refusals outside
// herdr, in a Worker and in a linked worktree.

import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { LOCAL_FILE } from "../../src/agentic-config.ts"
import { issueLeadName, specLeadName } from "../../src/worker-name.ts"
import { terminal } from "../hc-harness.ts"
import { CALLER, linkedWorktree, NAME, runCall, scenario, SPACE, start, TITLE } from "../lead-harness.ts"

const PROMPT = "/sdlc-delegate #326"
const TICKET = ["#326"]

describe("the Lead's name rule", () => {
  it("names an issue lead-<n>-<slug>: the first three words of the title that fit 32 characters", () => {
    assert.equal(issueLeadName(326, TITLE), NAME)
    assert.equal(issueLeadName(7, "Fix: the config!"), "lead-7-fix-the-config")
    assert.equal(issueLeadName(12345, "Reorganise internationalisation tooling"), "lead-12345-reorganise")
    assert.equal(issueLeadName(9, "!!!"), "lead-9")
  })

  it("names a spec lead-<slug> from its title, else from its file name", () => {
    assert.equal(specLeadName("docs/specs/x.md", "Skills that follow the CLI"), "lead-skills-that-follow")
    assert.equal(specLeadName("docs/specs/skill-frame.md", undefined), "lead-skill-frame")
    assert.equal(specLeadName("docs/specs/skill-frame.md", "!!!"), "lead-skill-frame")
  })
})

describe("dw-sdlc lead start", () => {
  it("names the Lead after the first issue, starts it in the caller's space, outliving it, in the main checkout, names its tab and reads the delivery back", () => {
    const run = start(TICKET, scenario())
    assert.equal(run.status, 0, run.stderr)
    assert.deepEqual(run.gh, [["issue", "view", "326", "--json", "title"]])
    assert.deepEqual(run.hc, [["get", CALLER, "--json"], runCall(run.root, PROMPT), ["get", "t7", "--json"]])
    assert.deepEqual(run.app, [["ls"], ["do", "tab.rename", "--id", "tb9", "--name", NAME]])
    assert.equal(run.stdout, `started ${NAME} (t7) in ${run.root}\n`)
    assert.equal(run.stderr, "")
  })

  it("sends every ticket and the model and effort words after them, an issue written alone made #<n>", () => {
    const run = start(["326", "#330:opus/high", "fable", "xhigh"], scenario())
    assert.equal(run.status, 0, run.stderr)
    assert.deepEqual(run.hc[1], runCall(run.root, "/sdlc-delegate #326 #330:opus/high fable xhigh"))
    assert.deepEqual(run.gh, [["issue", "view", "326", "--json", "title"]], "only the first ticket names the Lead")
  })

  it("names the Lead after a Brief file with lead- in the place of worker-, reading nothing", () => {
    const path = "/repo/.git/dw-sdlc/briefs/worker-release-tag-links.md"
    const run = start([path], scenario())
    assert.equal(run.status, 0, run.stderr)
    assert.deepEqual(run.hc[1], runCall(run.root, `/sdlc-delegate ${path}`, { name: "lead-release-tag-links" }))
    assert.deepEqual(run.gh, [])
  })

  it("names the Lead after a spec's first heading, else its file name", () => {
    const run = start(["spec.md"], scenario())
    assert.equal(run.status, 2, "the spec is not there yet")
    assert.match(run.stderr, /cannot read the spec spec\.md/)
    assert.deepEqual(run.hc, [])

    const titled = start(["docs/spec.md"], scenario(), {
      files: { "docs/spec.md": "intro\n\n# Skills that follow the CLI\n" }
    })
    assert.equal(titled.status, 0, titled.stderr)
    assert.deepEqual(
      titled.hc[1],
      runCall(titled.root, "/sdlc-delegate docs/spec.md", { name: "lead-skills-that-follow" })
    )

    const plain = start(["docs/skill-frame.md"], scenario(), { files: { "docs/skill-frame.md": "no heading\n" } })
    assert.equal(plain.status, 0, plain.stderr)
    assert.deepEqual(
      plain.hc[1],
      runCall(plain.root, "/sdlc-delegate docs/skill-frame.md", { name: "lead-skill-frame" })
    )
  })

  it("takes --name for a name in the dev's words and reads nothing", () => {
    const run = start(["#326", "--name", "lead-my-words"], scenario())
    assert.equal(run.status, 0, run.stderr)
    assert.deepEqual(run.hc[1], runCall(run.root, PROMPT, { name: "lead-my-words" }))
    assert.deepEqual(run.gh, [])
  })

  it("takes worker.command without --dangerously-skip-permissions and without any --worktree", () => {
    const command = "cswap run priv -- --dangerously-skip-permissions --worktree --model opus -w spare --worktree=x"
    const run = start(TICKET, scenario(), { files: { [LOCAL_FILE]: { worker: { command } } } })
    assert.equal(run.status, 0, run.stderr)
    assert.deepEqual(
      run.hc[1],
      runCall(run.root, PROMPT, { command: ["cswap", "run", "priv", "--", "--model", "opus"] })
    )
  })

  it("lists the hc run under performed when exit 2 comes after it, since a terminal may stand", () => {
    const run = start([...TICKET, "--json"], { ...scenario(), hc: { ...scenario().hc, run: { stdout: "{}" } } })
    assert.equal(run.status, 2, run.stderr)
    assert.deepEqual(JSON.parse(run.stdout), {
      error: "hc run answered no address for the terminal it started",
      remedy: "check hc ls before starting it again",
      performed: [{ action: "hc run", command: `hc run --bg --name ${NAME}`, ok: null }]
    })
  })

  it("prints what it started as JSON on request, with no step left for the agent", () => {
    const run = start([...TICKET, "--json"], scenario())
    assert.equal(run.status, 0, run.stderr)
    assert.deepEqual(JSON.parse(run.stdout), {
      name: NAME,
      address: "t7",
      prompt: PROMPT,
      command: "claude",
      cwd: run.root,
      delivered: true,
      tab: "renamed",
      next: []
    })
  })

  it("leaves the label and the tab alone when the caller sits in no herdr space", () => {
    const scene = scenario()
    scene.hc[`get ${CALLER}`] = terminal(CALLER)
    const run = start(TICKET, scene)
    assert.equal(run.status, 0, run.stderr)
    assert.deepEqual(run.hc[1], runCall(run.root, PROMPT, { space: false }))
    assert.deepEqual(run.app, [])
  })

  it("exits 1, never sending the first message again, when the Lead did not take it, and says to read the terminal", () => {
    const run = start(
      [...TICKET, "--json"],
      scenario({ firstMessage: { sent: false, reason: "the agent was not ready" } })
    )
    assert.equal(run.status, 1)
    assert.match(run.stderr, /t7\) started but its first message was not delivered: the agent was not ready/)
    assert.match(run.stderr, /hc read t7/)
    assert.deepEqual(JSON.parse(run.stdout).next, [{ by: "agent", run: "hc read t7 --lines 60" }])
    assert.equal(run.hc.filter((call) => call[0] === "run").length, 1)
    assert.equal(run.hc.filter((call) => call[0] === "send").length, 0)
  })

  it("refuses outside herdr before it calls hc", () => {
    const run = start(TICKET, scenario(), { env: { HC_TERMINAL_ID: "" } })
    assert.equal(run.status, 2)
    assert.match(run.stderr, /outside herdr/)
    assert.deepEqual(run.hc, [])
  })

  it("refuses in a linked worktree before it starts anything", () => {
    const { main, linked } = linkedWorktree()
    const run = start(TICKET, scenario(), { root: linked })
    assert.equal(run.status, 2)
    assert.match(run.stderr, /in a linked worktree/)
    assert.match(run.stderr, new RegExp(`from the main checkout, ${main}`))
    assert.deepEqual(run.hc, [["get", CALLER, "--json"]])
  })

  it("names a Worker as the refusal when the Worker sits in its linked worktree", () => {
    const { linked } = linkedWorktree()
    const scene = scenario()
    scene.hc[`get ${CALLER}`] = terminal(CALLER, { labels: { role: "worker", "herdr.space": SPACE } })
    const run = start(TICKET, scene, { root: linked })
    assert.equal(run.status, 2)
    assert.match(run.stderr, /in a Worker, t1/)
    assert.doesNotMatch(run.stderr, /linked worktree/)
  })

  it("refuses in a Worker, whose terminal carries the label role=worker, before it starts anything", () => {
    const scene = scenario()
    scene.hc[`get ${CALLER}`] = terminal(CALLER, { labels: { role: "worker", "herdr.space": SPACE } })
    const run = start(TICKET, scene)
    assert.equal(run.status, 2)
    assert.match(run.stderr, /in a Worker, t1: a Worker starts no session — end your turn and ask the Lead/)
    assert.deepEqual(run.hc, [["get", CALLER, "--json"]])
  })

  it("starts from a Lead's terminal, whose role label is lead", () => {
    const scene = scenario()
    scene.hc[`get ${CALLER}`] = terminal(CALLER, { labels: { role: "lead", "herdr.space": SPACE } })
    const run = start(TICKET, scene)
    assert.equal(run.status, 0, run.stderr)
  })

  it("refuses a bad name, no ticket, a first ticket that is no issue or path, or a ticket gh cannot read, before it calls hc", () => {
    const refusals: [string[], RegExp][] = [
      [["#326", "--name", "Bad Name"], /--name takes 1-32 of a-z, 0-9, - and _/],
      [["#326", "--name", "a".repeat(33)], /--name takes/],
      [[], /give the tickets the Lead takes/],
      [["fable", "#326"], /the first ticket is an issue such as '#525' or a path, not "fable"/],
      [["#326", "--wait", "x"], /--wait/]
    ]
    for (const [args, message] of refusals) {
      const run = start(args, scenario())
      assert.equal(run.status, 2, args.join(" "))
      assert.match(run.stderr, message)
      assert.deepEqual(run.hc, [], args.join(" "))
    }
    const unread = start(TICKET, scenario(), { gh: { "issue view": { stderr: "not found", exit: 1 } } })
    assert.equal(unread.status, 2)
    assert.match(unread.stderr, /gh cannot read issue #326: not found/)
    assert.match(unread.stderr, /name the Lead with --name/)
    assert.deepEqual(unread.hc, [])
  })

  it("answers its help without reading anything", () => {
    const run = start(["--help"], scenario())
    assert.equal(run.status, 0)
    assert.match(run.stdout, /--dry-run/)
    assert.deepEqual(run.hc, [])
    assert.deepEqual(run.gh, [])
  })
})
