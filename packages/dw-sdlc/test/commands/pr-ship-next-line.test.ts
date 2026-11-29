// `dw-sdlc pr ship` ends its plain answer with each step of `next` in order, marked agent or dev, a `run`
// step as its command and a `do` step as its line of judgement. The steps come from `src/next-step.ts`.

import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { repo, runBin } from "../harness.ts"
import { type Context, fakeGh, GREEN, HEAD, type Pr, RUN, served } from "../pr-harness.ts"

const REPOSITORY = "byarcadia-app/foundation"
const STARTED = "2026-10-31T11:01:00Z"
const PASSING: Context = { kind: "run", name: "Check", state: "SUCCESS", link: RUN, startedAt: STARTED }
const MERGE = `gh pr merge 40 --squash --match-head-commit ${HEAD}`

/** The exit status and the plain line of `pr ship 40 -R <repository>` for `pr`, the clock a minute after STARTED. */
function plain(pr: Pr): { status: number | null; line: string } {
  const gh = fakeGh({ graphql: [served(pr)] })
  const now = new Date(Date.parse(STARTED) + 60_000).toISOString()
  const run = runBin(["pr", "ship", "40", "-R", REPOSITORY], repo(), { ...gh.env, DW_SDLC_NOW: now })
  return { status: run.status, line: run.stdout.trimEnd() }
}

describe("dw-sdlc pr ship ends its plain line with the steps of next", () => {
  it("marks each step agent, a run as its command and a do as its line, in order", () => {
    const { status, line } = plain({ ...GREEN, mergeable: "CONFLICTING", mergeStateStatus: "DIRTY" })
    assert.equal(status, 10)
    assert.equal(
      line,
      "act fix-conflicts: conflicts with main" +
        " — agent: git fetch origin main && git rebase origin/main" +
        " — agent: resolve each conflict keeping both sides' intent, git rebase --continue, then git push --force-with-lease"
    )
  })

  it("prints a run step then a do step after it", () => {
    const { status, line } = plain({ ...GREEN, checks: [PASSING], reviewDecision: "CHANGES_REQUESTED" })
    assert.equal(status, 10)
    assert.equal(
      line,
      "act address-review: changes requested" +
        ` — agent: gh pr view 40 -R ${REPOSITORY} --json reviews` +
        " — agent: answer the review asking for changes with a push; with nothing to change it is the reviewer's turn: say so and stop"
    )
  })

  it("marks the dev's step dev", () => {
    const { status, line } = plain({ ...GREEN, checks: [PASSING] })
    assert.equal(status, 30)
    assert.equal(line, `park ready-to-merge: pr.merge is ask: the merge is the dev's — dev: ${MERGE}`)
  })

  it("marks a do step dev when the dev's judgement is the step", () => {
    const failing: Context = { ...PASSING, state: "FAILURE" }
    const red = (oid: string) => ({ oid, checks: [failing] })
    const { status, line } = plain({ ...GREEN, checks: [failing], history: [red("a1"), red("a2")] })
    assert.equal(status, 30)
    assert.ok(line.startsWith("park ci-limit: CI failed on 3 heads in a row"), line)
    assert.ok(
      line.endsWith(
        " — dev: fix the failing checks under details.checks yourself, then push" +
          ' — dev: say "merge without CI" to merge on a Gate mark, past the failing CI'
      ),
      line
    )
  })

  it("ends an answer with an empty next on its reason", () => {
    const { status, line } = plain({ ...GREEN, state: "CLOSED" })
    assert.equal(status, 30)
    assert.equal(line.includes(" — "), false, line)
  })
})
