// `dw-sdlc pr ship` on a head whose CI was cancelled with no newer push: no failure to fix, a run to start again.

import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { COMMITTED_FILE } from "../../src/agentic-config.ts"
import { repo, runBin } from "../harness.ts"
import { type Context, fakeGh, GREEN, type Pr, RUN, served } from "../pr-harness.ts"

const TARGET = ["40", "-R", "byarcadia-app/foundation", "--json"]
const STARTED = "2026-10-31T11:01:00Z"
const PASSING: Context = { kind: "run", name: "Check", state: "SUCCESS", link: RUN, startedAt: STARTED }
const FAILING: Context = { ...PASSING, name: "Lint", state: "FAILURE" }
const CANCELLED: Context = { ...PASSING, state: "CANCELLED" }
const RERUN = { by: "agent", run: "gh run rerun 41116749914 -R byarcadia-app/foundation" }

function ship(pr: Pr) {
  const gh = fakeGh({ graphql: [served(pr)] })
  const run = runBin(["pr", "ship", ...TARGET], repo({ files: { [COMMITTED_FILE]: { pr: { merge: "auto" } } } }), {
    ...gh.env,
    DW_SDLC_NOW: "2026-10-31T11:10:00Z"
  })
  assert.notEqual(run.stdout, "", `no document; exit ${run.status}: ${run.stderr}`)
  return { status: run.status, document: JSON.parse(run.stdout) as Record<string, unknown> }
}

describe("dw-sdlc pr ship on cancelled CI", () => {
  it("hands the agent a rerun of the cancelled run, never a merge", () => {
    const { status, document } = ship({ ...GREEN, checks: [CANCELLED] })
    assert.equal(status, 10)
    assert.deepEqual([document.status, document.action, document.actor], ["act", "rerun-ci", "agent"])
    assert.equal(document.reason, "1 check(s) cancelled, with no newer push")
    assert.deepEqual(document.next, [RERUN])
  })

  it("lists only the failing checks under fix-ci, the rerun riding in its blockers", () => {
    const { document } = ship({ ...GREEN, checks: [FAILING, CANCELLED] })
    assert.equal(document.action, "fix-ci")
    const { checks } = document.details as { checks: { name: string }[] }
    assert.deepEqual(
      checks.map(({ name }) => name),
      ["Lint"]
    )
    const blockers = document.blockers as { action: string; next: unknown[] }[]
    assert.deepEqual(
      blockers.map(({ action }) => action),
      ["rerun-ci"]
    )
  })
})
