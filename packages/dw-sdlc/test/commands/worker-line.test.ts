// `dw-sdlc worker line`: the bin spawned on a throwaway repository with the fake gh, reading the exit code,
// the JSON document and the plain line.

import assert from "node:assert/strict"
import { join } from "node:path"
import { describe, it } from "node:test"

import { briefWorkerName, issueWorkerName } from "../../src/worker-name.ts"
import { commit, git, repo, runBin, scratch, write } from "../harness.ts"
import { fakeGh, type Response } from "../pr-harness.ts"

const BRIEF = `/implement #12

Goal: build the line.
Model and effort: \`opus\`, \`xhigh\`: needs a design decision.
`
const WORKER_CONFIG = { worker: { command: "cswap run -- --dangerously-skip-permissions" } }

/** A repository with a commit, so it has a linked worktree to add, and a Brief file in a folder of its own. */
function scene(files: Record<string, string | object> = {}) {
  const root = repo({ files: { ".ai/agentic.config.json": WORKER_CONFIG, ...files } })
  git(root, "add", ".")
  commit(root, "-m", "init")
  const dir = scratch("briefs")
  const brief = join(dir, "worker-export-json.md")
  write(brief, BRIEF)
  return { root, dir, brief }
}

const issue = (title: string): Response => ({ stdout: JSON.stringify({ title }) })

type Answer = { details: { name: string; cwd: string; model: string; effort: string; line: string }; next: unknown[] }

function line(cwd: string, args: string[], gh: Record<string, Response> = {}) {
  const fake = fakeGh({ commands: gh })
  const run = runBin(["worker", "line", ...args], cwd, fake.env)
  return { run, calls: fake.calls() }
}

function answer(cwd: string, args: string[], gh: Record<string, Response> = {}): { answer: Answer; calls: string[][] } {
  const { run, calls } = line(cwd, [...args, "--json"], gh)
  assert.equal(run.status, 0, run.stderr)
  return { answer: JSON.parse(run.stdout) as Answer, calls }
}

describe("the name rule", () => {
  it("names an issue worker-<n>-<slug>: the first three words of the title, cut to fit 32 characters", () => {
    assert.equal(
      issueWorkerName(583, "worker line builds every Worker's start line and name"),
      "worker-583-worker-line-builds"
    )
    assert.equal(issueWorkerName(7, "Fix: the config!"), "worker-7-fix-the-config")
    assert.equal(issueWorkerName(1234, "Reorganise internationalisation tooling"), "worker-1234-reorganise")
    assert.equal(issueWorkerName(5, "x".repeat(40)), `worker-5-${"x".repeat(23)}`)
    assert.equal(issueWorkerName(9, "!!!"), "worker-9")
  })

  it("names a Brief file worker-<slug>, from its file name without the folder, the .md and a worker- prefix", () => {
    assert.equal(briefWorkerName("/tmp/x/worker-release-tag-links.md"), "worker-release-tag-links")
    assert.equal(briefWorkerName("/tmp/Export JSON.md"), "worker-export-json")
    assert.equal(briefWorkerName(`/tmp/${"a".repeat(8)}-${"b".repeat(30)}.md`), `worker-${"a".repeat(8)}`)
  })
})

describe("dw-sdlc worker line", () => {
  it("builds the start line from the main checkout, worker.command, the name and the Brief's model and effort", () => {
    const { root, brief } = scene()
    const { answer: doc, calls } = answer(root, ["--brief", brief])
    const text = BRIEF.trimEnd()
    const expected = `cd ${root} && cswap run -- --dangerously-skip-permissions --worktree worker-export-json --model opus --effort xhigh '${text}'`
    assert.deepEqual(doc, {
      details: { name: "worker-export-json", cwd: root, model: "opus", effort: "xhigh", line: expected },
      next: [{ by: "dev", run: expected }]
    })
    assert.deepEqual(calls, [], "no ticket, no gh")
  })

  it("names the Worker after the ticket's title, read with gh", () => {
    const { root, brief } = scene()
    const { answer: doc, calls } = answer(root, ["--brief", brief, "--ticket", "#583"], {
      "issue view": issue("worker line builds every Worker's start line")
    })
    assert.equal(doc.details.name, "worker-583-worker-line-builds")
    assert.match(doc.details.line, / --worktree worker-583-worker-line-builds --model /)
    assert.deepEqual(calls, [["issue", "view", "583", "--json", "title"]])
  })

  it("lets --name win over the ticket and the file name, and then calls no gh", () => {
    const { root, brief } = scene()
    const { answer: doc, calls } = answer(root, ["--brief", brief, "--ticket", "#583", "--name", "worker-mine"])
    assert.equal(doc.details.name, "worker-mine")
    assert.deepEqual(calls, [])
  })

  it("builds it from a linked worktree with the main checkout as the folder", () => {
    const { root, brief } = scene()
    const linked = join(scratch("linked"), "tree")
    git(root, "worktree", "add", "-q", "-b", "feat", linked)
    const { answer: doc } = answer(linked, ["--brief", brief])
    assert.equal(doc.details.cwd, root)
    assert.match(doc.details.line, new RegExp(`^cd ${root} && cswap run`))
  })

  it("lets --model and --effort override the Brief's line, each its own value", () => {
    const { root, brief } = scene()
    const both = answer(root, ["--brief", brief, "--model", "fable", "--effort", "max"]).answer
    assert.deepEqual([both.details.model, both.details.effort], ["fable", "max"])
    const one = answer(root, ["--brief", brief, "--effort", "low"]).answer
    assert.deepEqual([one.details.model, one.details.effort], ["opus", "low"])
  })

  it("takes worker.model and worker.effort for a Brief with no such line, and the defaults with no config", () => {
    const { root, dir } = scene({
      ".ai/agentic.config.json": { worker: { command: "claude", model: "haiku", effort: "medium" } }
    })
    const bare = join(dir, "worker-bare.md")
    write(bare, "Goal: nothing.\n")
    const configured = answer(root, ["--brief", bare]).answer
    assert.deepEqual([configured.details.model, configured.details.effort], ["haiku", "medium"])

    const plain = repo()
    const defaults = answer(plain, ["--brief", bare]).answer
    assert.match(
      defaults.details.line,
      / claude --worktree worker-bare --model sonnet --effort medium 'Goal: nothing\.'$/
    )
  })

  it("quotes the Brief whole, a single quote in it included", () => {
    const { root, dir } = scene()
    const odd = join(dir, "worker-odd.md")
    write(odd, "Goal: don't stop.\n")
    const { answer: doc } = answer(root, ["--brief", odd])
    assert.match(doc.details.line, / 'Goal: don'\\''t stop\.'$/)
  })

  it("prints one plain line that ends with the dev's step", () => {
    const { root, brief } = scene()
    const { run } = line(root, ["--brief", brief])
    assert.equal(run.status, 0, run.stderr)
    const { answer: doc } = answer(root, ["--brief", brief])
    assert.equal(run.stdout, `worker-export-json on opus at xhigh effort — dev: ${doc.details.line}\n`)
  })

  it("exits 2 when the Brief is missing, its line is bad, or gh cannot read the ticket", () => {
    const { root, dir, brief } = scene()
    const missing = line(root, ["--brief", join(dir, "none.md")])
    assert.equal(missing.run.status, 2)
    assert.match(missing.run.stderr, /cannot read the Brief/)

    const bad = join(dir, "worker-bad.md")
    write(bad, "Model and effort: `<model>`, `high`: x.\n")
    const badLine = line(root, ["--brief", bad])
    assert.equal(badLine.run.status, 2)
    assert.match(badLine.run.stderr, /Model and effort line of the Brief .* is bad: model/)
    assert.equal(line(root, ["--brief", bad, "--model", "opus"]).run.status, 0, "a flag overrides the bad value")

    const unread = line(root, ["--brief", brief, "--ticket", "#9", "--json"], {
      "issue view": { exit: 1, stderr: "GraphQL: Could not resolve to an issue\n" }
    })
    assert.equal(unread.run.status, 2)
    assert.deepEqual(JSON.parse(unread.run.stdout), {
      error: "gh cannot read issue #9: GraphQL: Could not resolve to an issue",
      remedy: "check the number, or name the Worker with --name",
      performed: []
    })
  })

  it("exits 2 with the usage for a ticket or name it cannot read, and prints --help", () => {
    const { root, brief } = scene()
    assert.match(
      line(root, ["--brief", brief, "--ticket", "spec.md"]).run.stderr,
      /--ticket takes an issue such as #12/
    )
    assert.match(line(root, ["--brief", brief, "--name", "Bad Name"]).run.stderr, /--name takes 1-32 of a-z/)
    assert.match(line(root, []).run.stderr, /--brief <file>/)
    const help = runBin(["worker", "line", "--help"], root)
    assert.equal(help.status, 0)
    assert.match(help.stdout, /^Usage: dw-sdlc worker line --brief <file>/)
    assert.match(help.stdout, /Exit 0 the line is built\. Exit 2 when it cannot run/)
  })
})
