// `dw-sdlc pr review` spawned on a throwaway repository with a remote and the fake `gh` first on PATH: a full
// review and its level, the reviewer of the config and of the call, a re-check, a head already reviewed, a base
// that moved, the checks before it reads, and --post with the review it publishes or refuses.

import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, it } from "node:test"

import { COMMITTED_FILE } from "../../src/agentic-config.ts"
import { markerOf } from "../../src/review-scope.ts"
import { commit, git, repo, type Run, runBin, scratch, write } from "../harness.ts"
import { fakeGh, type Response } from "../pr-harness.ts"

type Files = Record<string, string | object>

/** A checkout on `feat/x` whose origin holds `files` on main, and the bare origin. */
function checkout(files: Files = {}): { root: string; bare: string } {
  const root = repo({ files })
  git(root, "symbolic-ref", "HEAD", "refs/heads/main")
  git(root, "add", "-A")
  commit(root, "--allow-empty", "-m", "base")
  const bare = join(scratch("bare"), "origin.git")
  git(root, "clone", "-q", "--bare", root, bare)
  git(root, "remote", "add", "origin", bare)
  git(root, "fetch", "-q", "origin")
  git(root, "switch", "-q", "-c", "feat/x", "--track", "origin/main")
  return { root, bare }
}

/** A commit on the checkout writing `lines` lines to `path`; its sha. */
function change(root: string, path: string, lines: number, message = `change ${path}`): string {
  write(join(root, path), Array.from({ length: lines }, (_, n) => `line ${n + 1}`).join("\n") + "\n")
  git(root, "add", path)
  commit(root, "-m", message)
  return git(root, "rev-parse", "HEAD").trim()
}

function view(head: string, extra: Record<string, unknown> = {}): Response {
  return {
    stdout: JSON.stringify({
      number: 7,
      url: "https://github.com/o/r/pull/7",
      title: "feat: x",
      body: "Closes #5\n\nWhy it exists.",
      state: "OPEN",
      baseRefName: "main",
      headRefOid: head,
      closingIssuesReferences: [{ number: 5 }],
      ...extra
    })
  }
}

function reviews(...bodies: string[]): Response {
  return { stdout: JSON.stringify([bodies.map((body) => ({ body }))]) }
}

const POSTED: Response = { stdout: JSON.stringify({ html_url: "https://github.com/o/r/pull/7#pullrequestreview-1" }) }

type Called = Run & { calls: string[][]; json: Record<string, any> | undefined }

function review(
  root: string,
  args: string[],
  commands: Record<string, Response | Response[]>,
  env: NodeJS.ProcessEnv = {}
): Called {
  const gh = fakeGh({ commands: { "api --paginate": reviews(), "api -X": POSTED, ...commands } })
  const ran = runBin(["pr", "review", ...args], root, { ...gh.env, ...env })
  let json: Record<string, any> | undefined
  try {
    json = JSON.parse(ran.stdout)
  } catch {
    json = undefined
  }
  return { ...ran, calls: gh.calls(), json }
}

function ok(run: Called): Record<string, any> {
  assert.equal(run.status, 0, `exit ${run.status}\nstdout: ${run.stdout}\nstderr: ${run.stderr}`)
  assert.ok(run.json, run.stdout)
  return run.json
}

function stopped(run: Called): Record<string, any> {
  assert.equal(run.status, 2, `exit ${run.status}\nstdout: ${run.stdout}\nstderr: ${run.stderr}`)
  assert.ok(run.json, run.stdout)
  return run.json
}

/** `pr review --post` of a review holding `threads`, read at a first commit and posted on the head after a fix. */
function posting(threads: object[], body: unknown = "## sdlc-pr-review · light · clean") {
  const { root } = checkout()
  const first = change(root, "src/a.ts", 10)
  const head = change(root, "src/b.ts", 4, "fix")
  const file = join(scratch("review"), "review.json")
  write(file, JSON.stringify({ body, threads }))
  const run = review(root, ["--post", file, "--reviewed", first, "--json"], { "pr view": view(head) })
  return { run, first, head }
}

describe("dw-sdlc pr review", () => {
  it("reads a small change as a full light review, with the intent, the closed issue and the four next steps", () => {
    const { root } = checkout({ "AGENTS.md": "# rules\n", "CODING_STANDARDS.md": "# standards\n" })
    const head = change(root, "src/a.ts", 10)
    const run = review(root, ["--json"], { "pr view": view(head) })
    const { details, next } = ok(run)
    const base = git(root, "merge-base", "origin/main", "HEAD").trim()
    assert.deepEqual(details.pullRequest, {
      number: 7,
      url: "https://github.com/o/r/pull/7",
      title: "feat: x",
      repo: "o/r",
      base: "main",
      head,
      closes: [5],
      intent: "Closes #5\n\nWhy it exists."
    })
    assert.equal(details.mode, "full")
    assert.equal(details.since, null)
    assert.equal(details.level, "light")
    assert.equal(details.levelReason, "auto: 10 lines")
    assert.deepEqual(details.lenses, ["light"])
    assert.equal(details.reviewer, null)
    assert.deepEqual(details.diff, {
      command: `git diff ${base} ${head}`,
      lines: 10,
      files: [{ path: "src/a.ts", added: 10, removed: 0, ranges: "1-10" }]
    })
    assert.deepEqual(details.standards, ["AGENTS.md", "CODING_STANDARDS.md"])
    assert.deepEqual([details.primitives, details.primitivesProblem], [null, null])
    assert.deepEqual(
      next.map((step: Record<string, string>) => step.by),
      ["agent", "agent", "agent", "agent"]
    )
    assert.equal(next[3].run, `dw-sdlc pr review 7 -R o/r --post <file> --reviewed ${head} --json`)
    assert.deepEqual(run.calls[0], [
      "pr",
      "view",
      "--json",
      "number,url,title,body,state,baseRefName,headRefOid,closingIssuesReferences"
    ])
    assert.deepEqual(run.calls[1], ["api", "--paginate", "--slurp", "repos/o/r/pulls/7/reviews"])
  })

  it("names the problem of an invalid catalogue in place of the Primitives, never reading it as none", () => {
    const { root } = checkout({ ".ai/primitives.json": { version: 1 } })
    const head = change(root, "src/a.ts", 3)
    const { details } = ok(review(root, ["--json"], { "pr view": view(head) }))
    assert.equal(details.primitives, null)
    assert.match(details.primitivesProblem, /\S/)
  })

  it("stops on a pull request whose url names no repository", () => {
    const { root } = checkout()
    const head = change(root, "src/a.ts", 3)
    const { error } = stopped(review(root, ["--json"], { "pr view": view(head, { url: "https://github.com/o" }) }))
    assert.match(error, /url is "https:\/\/github.com\/o", not the address of a pull request/)
  })

  it("takes standard past 100 lines and runs the config's reviewer there, but not at light", () => {
    const { root } = checkout({ [COMMITTED_FILE]: { review: { skill: "/pr-review-toolkit:review-pr" } } })
    const small = change(root, "src/a.ts", 5)
    const light = ok(review(root, ["--json"], { "pr view": view(small) })).details
    assert.deepEqual([light.level, light.lenses, light.reviewer], ["light", ["light"], "/pr-review-toolkit:review-pr"])
    const big = change(root, "src/b.ts", 120)
    const standard = ok(review(root, ["--json"], { "pr view": view(big) })).details
    assert.equal(standard.levelReason, "auto: 125 lines, past 100")
    assert.deepEqual(standard.lenses, ["correctness", "canon", "reviewer"])
  })

  it("runs a reviewer the call names at every level, over the config's, and deep adds the second pass", () => {
    const { root } = checkout({ [COMMITTED_FILE]: { review: { skill: "/team-review" } } })
    const head = change(root, "src/a.ts", 5)
    const named = ok(review(root, ["--reviewer", "/security-review", "--json"], { "pr view": view(head) })).details
    assert.deepEqual([named.lenses, named.reviewer], [["light", "reviewer"], "/security-review"])
    const deep = ok(review(root, ["--level", "deep", "--json"], { "pr view": view(head) })).details
    assert.deepEqual([deep.level, deep.levelReason], ["deep", "set by --level"])
    assert.deepEqual(deep.lenses, ["correctness", "canon", "reviewer", "second-pass"])
  })

  it("re-checks the commits since the head an earlier review read, judging the level on the whole change", () => {
    const { root } = checkout()
    const first = change(root, "src/a.ts", 80)
    const head = change(root, "src/b.ts", 30, "fix the review")
    const run = review(root, ["--json"], {
      "pr view": view(head),
      "api --paginate": reviews("LGTM", `the table\n${markerOf(first)}`, "a person's note")
    })
    const { details } = ok(run)
    assert.deepEqual([details.mode, details.since, details.modeReason], ["recheck", first, null])
    assert.deepEqual(details.lenses, ["recheck"])
    assert.equal(details.diff.command, `git diff ${first} ${head}`)
    assert.deepEqual(
      details.diff.files.map(({ path }: { path: string }) => path),
      ["src/b.ts"]
    )
    assert.equal(details.level, "standard", "110 lines in all")
    assert.equal(details.earlierReview, `the table\n${markerOf(first)}`, "the earlier review's body, from the CLI")
  })

  it("carries no earlier review on a full review, even with one posted", () => {
    const { root } = checkout()
    const first = change(root, "src/a.ts", 5)
    const head = change(root, "src/b.ts", 3, "fix")
    const posted = { "pr view": view(head), "api --paginate": reviews(`the table\n${markerOf(first)}`) }
    const full = ok(review(root, ["--level", "deep", "--json"], posted)).details
    assert.deepEqual([full.mode, full.earlierReview], ["full", null])
    const none = ok(review(root, ["--json"], { "pr view": view(head) })).details
    assert.deepEqual([none.mode, none.earlierReview], ["full", null])
  })

  it("asks for a full review of a re-check when the call names a reviewer, the reason naming it", () => {
    const { root } = checkout({ [COMMITTED_FILE]: { review: { skill: "/team-review" } } })
    const first = change(root, "src/a.ts", 5)
    const head = change(root, "src/b.ts", 3, "fix")
    const posted = { "pr view": view(head), "api --paginate": reviews(markerOf(first)) }
    const config = ok(review(root, ["--json"], posted)).details
    assert.deepEqual([config.mode, config.reviewer], ["recheck", "/team-review"], "the config's reviewer asks nothing")
    const named = ok(review(root, ["--reviewer", "/security-review", "--json"], posted)).details
    assert.deepEqual(
      [named.mode, named.since, named.modeReason, named.lenses, named.reviewer],
      ["full", first, "--reviewer /security-review asks for a full review", ["light", "reviewer"], "/security-review"]
    )
    const both = ok(review(root, ["--level", "deep", "--reviewer", "/x", "--json"], posted)).details
    assert.equal(both.modeReason, "--level deep and --reviewer /x ask for a full review")
  })

  it("leaves the lockfiles out of the diff the lenses run, and its files", () => {
    const { root } = checkout()
    change(root, "pnpm-lock.yaml", 500)
    const head = change(root, "src/a.ts", 10)
    const { details } = ok(review(root, ["--json"], { "pr view": view(head) }))
    const base = git(root, "merge-base", "origin/main", "HEAD").trim()
    assert.equal(details.diff.command, `git diff ${base} ${head} -- . ':(exclude)pnpm-lock.yaml'`)
    assert.deepEqual(
      details.diff.files.map(({ path }: { path: string }) => path),
      ["src/a.ts"]
    )
    assert.equal(details.diff.lines, 10)
    assert.equal(details.level, "light")
    const lenses = git(root, "diff", "--stat", base, head, "--", ".", ":(exclude)pnpm-lock.yaml")
    assert.doesNotMatch(lenses, /pnpm-lock/)
  })

  it("answers reviewed when the earlier review read the head, the dev's next step the Ship script", () => {
    const { root } = checkout()
    const head = change(root, "src/a.ts", 5)
    const { details, next } = ok(
      review(root, ["--json"], { "pr view": view(head), "api --paginate": reviews(markerOf(head)) })
    )
    assert.deepEqual([details.mode, details.lenses], ["reviewed", []])
    assert.deepEqual(next, [{ by: "dev", run: "/sdlc-pr-ship" }])
  })

  it("reviews in full when --level is given, or when the base moved under the earlier review", () => {
    const { root, bare } = checkout()
    const first = change(root, "src/a.ts", 5)
    const other = scratch("other")
    git(other, "clone", "-q", bare, "work")
    const work = join(other, "work")
    change(work, "main.txt", 1)
    git(work, "push", "-q", "origin", "main")
    git(root, "fetch", "-q", "origin")
    // A merge commits, so it takes the fixed identity `commit` uses: CI has none.
    git(root, "-c", "user.email=t@example.com", "-c", "user.name=t", "merge", "-q", "--no-edit", "origin/main")
    const head = git(root, "rev-parse", "HEAD").trim()
    const earlier = reviews(markerOf(first))
    const moved = ok(review(root, ["--json"], { "pr view": view(head), "api --paginate": earlier })).details
    assert.deepEqual(
      [moved.mode, moved.modeReason],
      ["full", `the base moved since the review of ${first.slice(0, 7)}`]
    )
    const asked = ok(review(root, ["--level", "light", "--json"], { "pr view": view(head), "api --paginate": earlier }))
    assert.equal(asked.details.mode, "full")
  })

  it("stops with exit 2 when the checkout is not at the pull request's head, or there is no pull request", () => {
    const { root } = checkout()
    change(root, "src/a.ts", 5)
    const behind = stopped(review(root, ["--json"], { "pr view": view("a".repeat(40)) }))
    assert.match(behind.error, /is not the head aaaaaaa of #7/)
    assert.match(behind.remedy, /gh pr checkout 7/)
    assert.deepEqual(behind.performed, [])
    const none = stopped(review(root, ["--json"], { "pr view": { stderr: "no pull requests found", exit: 1 } }))
    assert.equal(none.remedy, "open one with /sdlc-pr-open")
    const closed = stopped(
      review(root, ["--json"], { "pr view": view(git(root, "rev-parse", "HEAD").trim(), { state: "MERGED" }) })
    )
    assert.match(closed.error, /is merged, not open/)
  })

  it("refuses a bad call before any gh call", () => {
    const { root } = checkout()
    for (const args of [
      ["--post", "f.json"],
      ["--level", "huge"],
      ["--post", "f.json", "--reviewed", "abc"],
      ["--post", "f.json", "--reviewed", "a".repeat(40), "--level", "light"],
      ["1", "2"]
    ]) {
      const run = review(root, [...args, "--json"], {})
      assert.equal(run.status, 2, args.join(" "))
      assert.deepEqual(run.calls, [], args.join(" "))
    }
  })

  describe("--post", () => {
    it("posts one COMMENT review on the head, the body marked with the head the review read, each thread on its line", () => {
      const { run, first, head } = posting([{ path: "src/b.ts", line: 2, body: "decide: keep it?" }])
      const { details, next } = ok(run)
      assert.deepEqual(details, {
        url: "https://github.com/o/r/pull/7#pullrequestreview-1",
        threads: 1,
        reviewed: first
      })
      assert.deepEqual(next, [{ by: "dev", run: "/sdlc-pr-ship" }])
      const call = run.calls.find((args) => args[0] === "api" && args[1] === "-X")
      assert.ok(call, JSON.stringify(run.calls))
      assert.deepEqual(call.slice(0, 4), ["api", "-X", "POST", "repos/o/r/pulls/7/reviews"])
      const payload = JSON.parse(readFileSync(call[5] ?? "", "utf8"))
      assert.deepEqual(payload, {
        commit_id: head,
        event: "COMMENT",
        body: `## sdlc-pr-review · light · clean\n\nReviewed: \`${first.slice(0, 7)}\`\n${markerOf(first)}\n`,
        comments: [{ path: "src/b.ts", line: 2, side: "RIGHT", body: "decide: keep it?" }]
      })
    })

    describe("right after a push", () => {
      // Under DW_SDLC_NOW the wait moves its clock instead of sleeping; the looks it makes are the same.
      const NOW = { DW_SDLC_NOW: "2026-12-01T00:00:00Z" }

      function pushed(views: (first: string, head: string) => Response[]) {
        const { root } = checkout()
        const first = change(root, "src/a.ts", 10)
        const head = change(root, "src/b.ts", 4, "fix")
        const file = join(scratch("review"), "review.json")
        write(file, JSON.stringify({ body: "## sdlc-pr-review · light · clean", threads: [] }))
        const run = review(
          root,
          ["--post", file, "--reviewed", first, "--json"],
          { "pr view": views(first, head) },
          NOW
        )
        return { run, head, views: run.calls.filter((call) => call[0] === "pr" && call[1] === "view").length }
      }

      it("waits for GitHub to report the pushed head, then posts on it", () => {
        const { run, head, views } = pushed((first, pushedHead) => [view(first), view(first), view(pushedHead)])
        const { details } = ok(run)
        assert.equal(details.url, "https://github.com/o/r/pull/7#pullrequestreview-1")
        assert.equal(views, 3, "the call's own look and two more")
        const call = run.calls.find((args) => args[0] === "api" && args[1] === "-X")
        assert.ok(call, JSON.stringify(run.calls))
        assert.equal(JSON.parse(readFileSync(call[5] ?? "", "utf8")).commit_id, head)
      })

      it("exits 2 when GitHub still reports the old head past the bound, posting nothing", () => {
        const { run, views } = pushed((first) => [view(first)])
        const { error, remedy, performed } = stopped(run)
        assert.match(error, /GitHub still reports the head \w{7} of #7, not the pushed \w{7}, after 30 s/)
        assert.match(remedy, /check the push reached GitHub/)
        assert.deepEqual(performed, [])
        assert.equal(views, 11, "the call's own look and ten more")
        assert.equal(
          run.calls.some((args) => args[1] === "-X"),
          false
        )
      })

      it("does not wait for a head the checkout does not descend from", () => {
        const { run, views } = pushed(() => [view("a".repeat(40))])
        assert.match(stopped(run).error, /is not the head aaaaaaa of #7/)
        assert.equal(views, 1)
      })

      it("lists the bound in --help", () => {
        const { root } = checkout()
        const help = runBin(["pr", "review", "--help"], root, {})
        assert.match(help.stdout, /looks every\s+3 s for up to 30 s for the pushed head/)
      })
    })

    it("refuses a thread off the head's changed lines, posting nothing", () => {
      const { run } = posting([
        { path: "src/b.ts", line: 9, body: "x" },
        { path: "README.md", line: 1, body: "y" }
      ])
      const { error, remedy } = stopped(run)
      assert.match(error, /off the changed lines of the head: src\/b\.ts:9, README\.md:1/)
      assert.match(remedy, /anchor each on the changed line/)
      assert.equal(
        run.calls.some((args) => args[1] === "-X"),
        false
      )
    })

    it("refuses a review of another shape, naming the field", () => {
      const { run } = posting([{ path: "src/b.ts", line: "2", body: "x" }])
      const { error, remedy } = stopped(run)
      assert.match(error, /threads\[0\]\.line/)
      assert.match(remedy, /\{ body, threads: \[\{ path, line, body \}\] \}/)
    })
  })
})
