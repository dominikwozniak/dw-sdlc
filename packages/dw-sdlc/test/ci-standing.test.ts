// The head's CI standing read straight from a pull request as GitHub reports it: which parts hold, and how
// they exclude each other, with no bin and no fake gh.

import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { ciStandingOf } from "../src/pr/ci.ts"
import { parsePr } from "../src/pr/state.ts"
import { type Commit, type Context, GREEN, type Pr, RUN, served } from "./pr-harness.ts"

const STARTED = "2026-10-31T11:01:00Z"
const PASSING: Context = { kind: "run", name: "Check", state: "SUCCESS", link: RUN, startedAt: STARTED }
const FAILING: Context = { ...PASSING, state: "FAILURE" }
const SKIPPED: Context = { ...PASSING, state: "SKIPPED" }
/** A job GitHub refused to start: failed at once, no step run, as a billing lock leaves it. */
const REFUSED: Context = { ...FAILING, steps: 0 }
const MARKED: Context = { kind: "status", name: "dw-sdlc/gate", state: "SUCCESS" }
const red = (oid: string): Commit => ({ oid, checks: [FAILING] })

/** The standing of `pr` at `seconds` after its commit, a Gate mark standing in for CI unavailable unless said. */
function standing(pr: Pr, seconds = 600, markStandsIn = true) {
  const state = parsePr(served(pr).stdout ?? "", pr.repo)
  return ciStandingOf(state, markStandsIn, Date.parse(pr.committedAt) + seconds * 1000)
}

const names = (checks: { name: string }[]): string[] => checks.map(({ name }) => name)

describe("the head's CI standing", () => {
  it("holds nothing on a green head", () => {
    assert.deepEqual(standing(GREEN), {
      limit: null,
      failing: [],
      cancelled: [],
      unavailable: [],
      unverified: null,
      pending: null,
      proven: false
    })
  })

  it("at the CI limit holds no failing check, the red ones under the limit", () => {
    const at = standing({ ...GREEN, checks: [FAILING], history: [red("a1"), red("a2")] })
    assert.equal(at.limit?.heads, 3)
    assert.deepEqual(names(at.limit?.red ?? []), ["Check"])
    assert.deepEqual(at.failing, [])
    assert.deepEqual(names(standing({ ...GREEN, checks: [FAILING], history: [red("a1")] }).failing), ["Check"])
  })

  it("leaves CI unavailable to a Gate mark, none on a head the mark stands on, on a draft, or under ci", () => {
    assert.deepEqual(names(standing({ ...GREEN, checks: [REFUSED] }).unavailable), ["Check"])
    assert.deepEqual(standing({ ...GREEN, checks: [REFUSED, MARKED] }).unavailable, [])
    assert.deepEqual(standing({ ...GREEN, draft: true, checks: [REFUSED] }).unavailable, [])
    const underCi = standing({ ...GREEN, checks: [REFUSED] }, 600, false)
    assert.deepEqual([underCi.unavailable, names(underCi.failing)], [[], ["Check"]])
  })

  it("is unverified while no check ran: a wait within the grace, then none or skipped; never on a draft", () => {
    assert.equal(standing({ ...GREEN, checks: [] }, 60).unverified, "wait")
    assert.equal(standing({ ...GREEN, checks: [] }).unverified, "none")
    assert.equal(standing({ ...GREEN, checks: [SKIPPED] }).unverified, "skipped")
    assert.equal(standing({ ...GREEN, draft: true, checks: [] }).unverified, null)
  })

  it("counts the grace from the latest sign of the head on GitHub, not from an older commit time", () => {
    const old: Pr = { ...GREEN, checks: [], committedAt: "2026-10-31T10:00:00Z" }
    // Committed an hour before; the pull request opened, or a check suite of the head created, a minute ago.
    const now = Date.parse("2026-10-31T11:01:00Z")
    const at = (pr: Pr) => ciStandingOf(parsePr(served(pr).stdout ?? "", pr.repo), true, now).unverified
    assert.equal(at(old), "none")
    assert.equal(at({ ...old, createdAt: "2026-10-31T11:00:00Z" }), "wait")
    assert.equal(at({ ...old, suites: ["2026-10-31T11:00:30Z", "2026-10-31T11:00:10Z"] }), "wait")
    // Suites null, as the schema allows: the commit and the opening still count.
    assert.equal(at({ ...old, suites: null, createdAt: "2026-10-31T11:00:00Z" }), "wait")
  })

  it("holds a cancelled check apart from the failing ones, and none beside a failure the next push replaces", () => {
    const cancelled: Context = { ...PASSING, state: "CANCELLED" }
    assert.deepEqual(names(standing({ ...GREEN, checks: [PASSING, cancelled] }).cancelled), ["Check"])
    const beside = standing({ ...GREEN, checks: [{ ...FAILING, name: "Lint" }, cancelled] })
    assert.deepEqual([names(beside.failing), beside.cancelled], [["Lint"], []])
    const atLimit = standing({ ...GREEN, checks: [FAILING, cancelled], history: [red("a1"), red("a2")] })
    assert.deepEqual(atLimit.cancelled, [])
  })

  it("holds the pending checks with when they started", () => {
    const pending = standing({ ...GREEN, checks: [{ ...PASSING, state: "IN_PROGRESS" }] }).pending
    assert.deepEqual([names(pending?.checks ?? []), pending?.start], [["Check"], Date.parse(STARTED)])
  })
})
