// `dw-sdlc pr ship` on a head it has just marked ready, under a CI that skips drafts: the draft's run
// left its check SKIPPED, and another check already passed. Until each skipped workflow's own run after
// the ready registers, its skip is no run: the head waits as unverified, never green, and never merges on it.

import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { COMMITTED_FILE } from "../../src/agentic-config.ts"
import { repo, runBin } from "../harness.ts"
import { type Context, fakeGh, GREEN, type Pr, type Response, RUN, served } from "../pr-harness.ts"

const TARGET = ["40", "-R", "byarcadia-app/foundation"]
const READY = ["pr", "ready", "40", "-R", "byarcadia-app/foundation"]
const AUTO = { [COMMITTED_FILE]: { pr: { merge: "auto" } } }

/** The time `seconds` after the head's commit, 11:00, as an ISO 8601 time. */
function after(seconds: number): string {
  return new Date(Date.parse(GREEN.committedAt) + seconds * 1000).toISOString()
}

// The timeline, in seconds from the head's commit: the draft run skips, the secrets scan passes, the
// script marks the pull request ready, and only then does the run ready_for_review starts register.
const SKIPPED_AT = 29
const SCANNED_AT = 47
const READY_AT = 63
const RUN_AT = 75

// The names GitHub gives them: the draft's skip and the ready's run of one workflow differ by job name.
const CHECK_WORKFLOW = "Quality Gate"
const SKIPPED: Context = {
  kind: "run",
  name: "Check",
  state: "SKIPPED",
  link: RUN,
  startedAt: after(SKIPPED_AT),
  workflow: CHECK_WORKFLOW
}
const SCAN: Context = {
  kind: "run",
  name: "secrets scan",
  state: "SUCCESS",
  startedAt: after(SCANNED_AT),
  workflow: "Secrets"
}
const READY_RUN: Context = {
  kind: "run",
  name: "Check / Check",
  state: "IN_PROGRESS",
  startedAt: after(RUN_AT),
  workflow: CHECK_WORKFLOW
}
/** A second workflow that skips drafts, whose run after the ready registers later than the Gate's. */
const E2E_SKIPPED: Context = { ...SKIPPED, name: "e2e", workflow: "E2E" }
const E2E_RUN: Context = { ...READY_RUN, name: "e2e / e2e", startedAt: after(RUN_AT + 20), workflow: "E2E" }

/** The draft as the script first reads it, and the head once it is ready. */
const DRAFT: Pr = { ...GREEN, draft: true, checks: [SKIPPED, SCAN] }
const READIED: Pr = { ...DRAFT, draft: false, readyAt: after(READY_AT) }

function ship(graphql: Response[], now: string) {
  const gh = fakeGh({ graphql })
  const run = runBin(["pr", "ship", ...TARGET, "--json"], repo({ files: AUTO }), { ...gh.env, DW_SDLC_NOW: now })
  const answer = run.stdout === "" ? {} : (JSON.parse(run.stdout) as Record<string, unknown>)
  const merged = gh.calls().some((call) => call[0] === "pr" && call[1] === "merge")
  return { ...run, answer, calls: gh.calls(), merged }
}

describe("dw-sdlc pr ship on a head whose draft run skipped", () => {
  it("marks the draft ready, then waits as unverified, never merging on the draft's skip", () => {
    const run = ship([served(DRAFT), served(READIED)], after(READY_AT + 8))
    assert.equal(run.status, 20, run.stderr)
    assert.deepEqual([run.answer.status, run.answer.reason], ["wait", "unverified"])
    assert.ok(
      run.calls.some((call) => call.join(" ") === READY.join(" ")),
      `no gh pr ready in ${JSON.stringify(run.calls)}`
    )
    assert.equal(run.merged, false, JSON.stringify(run.calls))
  })

  it("waits as unverified through the grace from the ready while no run after it registers", () => {
    for (const seconds of [1, 60, 120]) {
      const run = ship([served(READIED)], after(READY_AT + seconds))
      assert.equal(run.status, 20, `${seconds} s: ${run.stderr}`)
      assert.deepEqual([run.answer.status, run.answer.reason], ["wait", "unverified"], `${seconds} s`)
      assert.equal(run.merged, false, `${seconds} s`)
    }
  })

  it("waits on the run the ready starts once it registers, and merges when it passes", () => {
    const pending = ship([served({ ...READIED, checks: [SKIPPED, SCAN, READY_RUN] })], after(RUN_AT + 5))
    assert.equal(pending.status, 20, pending.stderr)
    assert.deepEqual([pending.answer.status, pending.answer.reason], ["wait", "ci-pending"])
    assert.equal(pending.merged, false)

    const passed = { ...READY_RUN, state: "SUCCESS" }
    const green = { ...READIED, checks: [SKIPPED, SCAN, passed] }
    const merging = ship([served(green), served({ ...green, state: "MERGED" })], after(RUN_AT + 60))
    assert.equal(merging.merged, true, merging.stderr)
  })

  it("fails on the run the ready starts when it fails, the draft's skip no pass", () => {
    const red = { ...READIED, checks: [SKIPPED, SCAN, { ...READY_RUN, state: "FAILURE", link: RUN }] }
    const run = ship([served(red)], after(RUN_AT + 60))
    assert.equal(run.status, 10, run.stderr)
    assert.equal(run.answer.action, "fix-ci")
    assert.equal(run.merged, false)
  })

  it("waits on a check with no start, and on one started the second of the ready, as no run since it", () => {
    for (const startedAt of [null, after(READY_AT)]) {
      const run = ship([served({ ...READIED, checks: [SKIPPED, { ...SCAN, startedAt }] })], after(READY_AT + 8))
      assert.equal(run.status, 20, `${startedAt}: ${run.stderr}`)
      assert.deepEqual([run.answer.status, run.answer.reason], ["wait", "unverified"], String(startedAt))
      assert.equal(run.merged, false, String(startedAt))
    }
  })

  it("waits for each workflow the draft skipped, the first workflow's run after the ready ending no other's", () => {
    const passed = { ...READY_RUN, state: "SUCCESS" }
    const first = ship([served({ ...READIED, checks: [SKIPPED, E2E_SKIPPED, SCAN, passed] })], after(RUN_AT + 10))
    assert.equal(first.status, 20, first.stderr)
    assert.deepEqual([first.answer.status, first.answer.reason], ["wait", "unverified"])
    assert.equal(first.merged, false, JSON.stringify(first.calls))

    const both = { ...READIED, checks: [SKIPPED, E2E_SKIPPED, SCAN, passed, { ...E2E_RUN, state: "SUCCESS" }] }
    const merging = ship([served(both), served({ ...both, state: "MERGED" })], after(RUN_AT + 60))
    assert.equal(merging.merged, true, merging.stderr)
  })

  it("waits on the draft's skip that GitHub records after the ready, a skip no run since it", () => {
    const late = { ...READIED, checks: [{ ...SKIPPED, startedAt: after(READY_AT + 2) }, SCAN] }
    const run = ship([served(late)], after(READY_AT + 8))
    assert.equal(run.status, 20, run.stderr)
    assert.deepEqual([run.answer.status, run.answer.reason], ["wait", "unverified"])
    assert.equal(run.merged, false, JSON.stringify(run.calls))
  })

  it("waits on another app's skip until a check of its name runs after the ready", () => {
    const app: Context = { kind: "run", name: "coverage", state: "NEUTRAL", startedAt: after(SKIPPED_AT) }
    const run = ship(
      [served({ ...READIED, checks: [app, SCAN, { ...READY_RUN, state: "SUCCESS" }] })],
      after(RUN_AT + 10)
    )
    assert.equal(run.status, 20, run.stderr)
    assert.deepEqual([run.answer.status, run.answer.reason], ["wait", "unverified"])
    assert.equal(run.merged, false, JSON.stringify(run.calls))
  })

  it("reads the draft's skip as any skip past the grace, when no run after the ready came", () => {
    const run = ship([served(READIED), served({ ...READIED, state: "MERGED" })], after(READY_AT + 121))
    assert.equal(run.merged, true, run.stderr)
  })

  it("reads a skip on a head committed after the ready as any skip, the head never a draft's", () => {
    const pushed = { ...GREEN, readyAt: after(-600), checks: [SKIPPED, SCAN] }
    const run = ship([served(pushed), served({ ...pushed, state: "MERGED" })], after(SCANNED_AT + 10))
    assert.equal(run.merged, true, run.stderr)
  })
})
