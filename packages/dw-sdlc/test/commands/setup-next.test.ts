// `dw-sdlc setup --json` and its Next steps, spawned on throwaway repositories: the question on a new
// dependency, a stop on any other refusal, the real run after a clean dry run, and the follow-ups of a real
// run, each only when its write happened. The PATH has no `cswap`, so the local layer is the same everywhere.

import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import { delimiter, join } from "node:path"
import { describe, it } from "node:test"

import { COMMITTED_FILE } from "../../src/agentic-config.ts"
import { commit, git, initRepo, lines, PACKAGE_ROOT, type Run, runBin as spawnBin, scratch, write } from "../harness.ts"

const PATH_WITHOUT_CSWAP = (process.env.PATH ?? "")
  .split(delimiter)
  .filter((dir) => !existsSync(join(dir, "cswap")))
  .join(delimiter)

const VERSION = String(JSON.parse(readFileSync(join(PACKAGE_ROOT, "package.json"), "utf8")).version)

type Step = { by: string; run?: string; do?: string }
type Document = {
  details: { dryRun: boolean; files: { file: string; outcome: string; detail?: string }[] }
  next: Step[]
}

/** A repository whose package.json holds `manifest`, with `config` as the committed config when given. */
function repository(manifest: object | string, config?: object, lockfile = "pnpm-lock.yaml"): string {
  const root = initRepo(scratch("setup-next"), { branch: "main", remote: "git@github.com:acme/app.git" })
  write(join(root, "package.json"), typeof manifest === "string" ? manifest : `${JSON.stringify(manifest)}\n`)
  write(join(root, lockfile), "")
  const files = ["package.json", lockfile]
  if (config !== undefined) {
    write(join(root, COMMITTED_FILE), `${JSON.stringify(config)}\n`)
    files.push(COMMITTED_FILE)
  }
  git(root, "add", ...files)
  commit(root, "-m", "init")
  return root
}

const PINNED = { devDependencies: { "dw-sdlc": VERSION } }
const UNPINNED = { name: "app" }
const WITH_GATE = { version: 1, gate: {} }

/** `setup <flags> --home <home> --json`, from the repository's root. */
function setupJson(root: string, home: string, ...flags: string[]): Run {
  return spawnBin(["setup", ...flags, "--home", home, "--json"], root, { PATH: PATH_WITHOUT_CSWAP })
}

function documentOf(run: Run): Document {
  return JSON.parse(run.stdout) as Document
}

/** Each step as `by: run`, or `by: do` where it has no command. */
function words(next: Step[]): string[] {
  return next.map((step) => `${step.by}: ${step.run ?? step.do}`)
}

/** The first two words of each step's command: which `dw-sdlc` command it runs. */
function commands(next: Step[]): string[] {
  return next.map(({ run = "" }) => run.split(" ").slice(0, 2).join(" "))
}

describe("the next of a dry run", () => {
  it("asks the dev about a new dependency at a refused package.json, and writes nothing", () => {
    const root = repository(UNPINNED)
    const run = setupJson(root, scratch("home"), "--dry-run")
    assert.equal(run.status, 1, run.stderr)
    const {
      details: { dryRun, files },
      next
    } = documentOf(run)
    assert.equal(dryRun, true)
    assert.equal(files.find(({ file }) => file === "package.json")?.outcome, "refused")
    assert.deepEqual(next, [
      {
        by: "agent",
        do: `ask the dev whether to pin dw-sdlc ${VERSION} as a devDependency; a yes also adds the gate key; on yes run the dry run again with --add-package`
      }
    ])
    assert.equal(JSON.parse(readFileSync(join(root, "package.json"), "utf8")).devDependencies, undefined)
  })

  it("gives the real run with the same flags, without --dry-run, after a clean dry run", () => {
    const root = repository(PINNED, WITH_GATE)
    const home = scratch("home")
    const run = setupJson(root, home, "--dry-run", "--convention", "ticket-key", "--force-push", "ask")
    assert.equal(run.status, 0, run.stderr)
    assert.deepEqual(documentOf(run).next, [
      { by: "agent", run: `dw-sdlc setup --home ${home} --convention ticket-key --force-push ask --json` }
    ])
  })

  it("carries --add-package into the real run when the dry run had it", () => {
    const root = repository(UNPINNED)
    const home = scratch("home")
    const run = setupJson(root, home, "--add-package", "--dry-run")
    assert.equal(run.status, 0, run.stderr)
    assert.deepEqual(documentOf(run).next, [{ by: "agent", run: `dw-sdlc setup --home ${home} --add-package --json` }])
  })

  it("quotes a flag value the shell would split", () => {
    const root = repository(PINNED, WITH_GATE)
    const home = join(scratch("home"), "with space")
    const run = setupJson(root, home, "--dry-run")
    assert.deepEqual(documentOf(run).next, [{ by: "agent", run: `dw-sdlc setup --home '${home}' --json` }])
  })

  it("stops with an empty next at any other refusal", () => {
    const cases: [string, string][] = [
      ["a package.json that is not an object", "[]\n"],
      ["a devDependencies that is not an object", JSON.stringify({ devDependencies: [] })]
    ]
    for (const [name, manifest] of cases) {
      const run = setupJson(repository(manifest), scratch("home"), "--add-package", "--dry-run")
      assert.equal(run.status, 1, name)
      assert.deepEqual(documentOf(run).next, [], name)
    }
  })

  it("stops with an empty next when another file is refused beside the new dependency", () => {
    const root = repository(UNPINNED)
    write(join(root, ".claude", "settings.local.json"), "[]\n")
    const run = setupJson(root, scratch("home"), "--dry-run")
    assert.equal(run.status, 1)
    const {
      details: { files },
      next
    } = documentOf(run)
    const refused = files.filter(({ outcome }) => outcome === "refused").map(({ file }) => file)
    assert.deepEqual(refused.toSorted(), [".claude/settings.local.json", "package.json"])
    assert.deepEqual(next, [])
  })

  it("stops with an empty next where a pin loosens the committed config", () => {
    const root = repository(PINNED, { version: 1, gate: {}, guardrails: { forcePush: "deny" } })
    const run = setupJson(root, scratch("home"), "--force-push", "lease", "--dry-run")
    assert.equal(run.status, 1)
    assert.deepEqual(documentOf(run).next, [])
  })
})

describe("the next of a real run", () => {
  it("follows a written package.json with the install, the config, the doctor and the gate", () => {
    const root = repository(UNPINNED)
    const home = scratch("home")
    const run = setupJson(root, home, "--add-package")
    assert.equal(run.status, 0, run.stderr)
    const {
      details: { dryRun, files },
      next
    } = documentOf(run)
    assert.equal(dryRun, false)
    assert.equal(files.find(({ file }) => file === "package.json")?.outcome, "wrote")
    assert.equal(files.find(({ file }) => file === COMMITTED_FILE)?.outcome, "wrote")
    assert.deepEqual(words(next), [
      "agent: pnpm install",
      "agent: dw-sdlc config",
      `agent: dw-sdlc doctor --home ${home} --json`,
      "agent: pnpm exec dw-sdlc gate"
    ])
  })

  it("leaves out the install when package.json was not written, and keeps the gate for a new gate key", () => {
    const run = setupJson(repository(PINNED), scratch("home"))
    assert.equal(run.status, 0, run.stderr)
    assert.deepEqual(commands(documentOf(run).next), ["dw-sdlc config", "dw-sdlc doctor", "pnpm exec"])
  })

  it("leaves out the gate when the gate key was not written", () => {
    const run = setupJson(repository(PINNED, WITH_GATE), scratch("home"))
    assert.equal(run.status, 0, run.stderr)
    assert.deepEqual(commands(documentOf(run).next), ["dw-sdlc config", "dw-sdlc doctor"])
  })

  it("gives no install and no gate in a repository without a package.json", () => {
    const root = initRepo(scratch("setup-next"), { branch: "main" })
    const run = setupJson(root, scratch("home"))
    assert.equal(run.status, 0, run.stderr)
    assert.ok(!documentOf(run).details.files.some(({ file }) => file === "package.json"))
    assert.deepEqual(commands(documentOf(run).next), ["dw-sdlc config", "dw-sdlc doctor"])
  })

  it("follows only what it wrote: a run that wrote nothing has an empty next", () => {
    const root = repository(PINNED, WITH_GATE)
    const home = scratch("home")
    assert.equal(setupJson(root, home).status, 0)
    const again = setupJson(root, home)
    assert.equal(again.status, 0, again.stderr)
    assert.ok(!documentOf(again).details.files.some(({ outcome }) => outcome === "wrote"))
    assert.deepEqual(documentOf(again).next, [])
  })

  it("stops at a refusal: an empty next for a loosening pin, the question for a new dependency", () => {
    const loosening = repository(PINNED, { version: 1, gate: {}, guardrails: { forcePush: "deny" } })
    const refused = setupJson(loosening, scratch("home"), "--force-push", "lease")
    assert.equal(refused.status, 1)
    assert.deepEqual(documentOf(refused).next, [])
    const unpinned = setupJson(repository(UNPINNED), scratch("home"))
    assert.equal(unpinned.status, 1)
    const [step, ...rest] = documentOf(unpinned).next
    assert.deepEqual(rest, [])
    assert.equal(step?.by, "agent")
    assert.match(step?.do ?? "", /^ask the dev whether to pin dw-sdlc /)
  })

  it("names the install and the gate of the repository's package manager", () => {
    const root = repository(UNPINNED, undefined, "package-lock.json")
    const run = setupJson(root, scratch("home"), "--add-package")
    assert.equal(run.status, 0, run.stderr)
    const [install, ...rest] = documentOf(run).next
    assert.equal(install?.run, "npm install")
    assert.equal(rest.at(-1)?.run, "npm exec dw-sdlc gate")
  })
})

describe("the plain answer of setup", () => {
  it("ends with the steps of next, each marked agent or dev, on a line of their own", () => {
    const root = repository(UNPINNED)
    const run = spawnBin(["setup", "--dry-run", "--home", scratch("home")], root, { PATH: PATH_WITHOUT_CSWAP })
    assert.equal(run.status, 1, run.stderr)
    assert.match(run.stdout, /^refused {5}package\.json — no dw-sdlc devDependency/m)
    assert.equal(
      lines(run.stdout).at(-1),
      `next — agent: ask the dev whether to pin dw-sdlc ${VERSION} as a devDependency; a yes also adds the gate key; on yes run the dry run again with --add-package`
    )
  })

  it("prints no next line when next is empty", () => {
    const root = repository(PINNED, WITH_GATE)
    const home = scratch("home")
    spawnBin(["setup", "--home", home], root, { PATH: PATH_WITHOUT_CSWAP })
    const again = spawnBin(["setup", "--home", home], root, { PATH: PATH_WITHOUT_CSWAP })
    assert.equal(again.status, 0)
    assert.ok(!lines(again.stdout).some((line) => line.startsWith("next")))
  })

  it("prints one document under --json: details and next", () => {
    const run = setupJson(repository(UNPINNED), scratch("home"), "--dry-run")
    assert.deepEqual(Object.keys(documentOf(run)), ["details", "next"])
  })
})
