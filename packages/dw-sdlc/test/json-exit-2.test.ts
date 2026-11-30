// Exit 2 under --json, as the bin answers it for every subcommand that takes --json: one document on
// stdout, { error, remedy, performed }, with no next; without --json the one line it always was.

import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { COMMITTED_FILE } from "../src/agentic-config.ts"
import { lines, repo, runBin } from "./harness.ts"
import { fakeHerdr } from "./hc-harness.ts"

const OUTSIDE_GIT = repo({ git: false })
const NO_ROOT = {
  error: "--root /no/such/directory is not a directory",
  remedy: "pass --root a directory inside the repository"
}
const HERDR_DOWN = fakeHerdr({ hc: { ls: { exit: 1, stderr: "herdr is down\n" } } })

/** `remedy` undefined where the test reads that there is one and not its words. */
type Stop = { args: string[]; env?: NodeJS.ProcessEnv; error: string | RegExp; remedy: string | null | undefined }

/** Each subcommand that takes --json, called so that it cannot run, with the problem and remedy it answers. */
const STOPS: Stop[] = [
  { args: ["gate", "--root", "/no/such/directory"], ...NO_ROOT },
  { args: ["check", "primitives", "--root", "/no/such/directory"], ...NO_ROOT },
  { args: ["doctor", "--root", "/no/such/directory"], ...NO_ROOT },
  { args: ["setup", "--root", "/no/such/directory"], ...NO_ROOT },
  { args: ["primitives", "--paths", "a.ts", "--root", "/no/such/directory"], ...NO_ROOT },
  { args: ["pr", "ship", "1", "2"], error: "name one pull request, not 2", remedy: null },
  { args: ["pr", "context"], error: `no git repository holds ${OUTSIDE_GIT}`, remedy: "run it from a checkout" },
  {
    args: ["pr", "open", "--title", "t", "--body-file", "/no/such/body.md"],
    error: `no git repository holds ${OUTSIDE_GIT}`,
    remedy: "run it from a checkout"
  },
  { args: ["pr", "review", "--level", "huge"], error: /--level takes light, standard, deep/, remedy: null },
  { args: ["recap"], error: `no git repository holds ${OUTSIDE_GIT}`, remedy: "run it from a checkout" },
  { args: ["references", "add", "extra"], error: /Unexpected argument 'extra'/, remedy: null },
  { args: ["references", "inspect"], error: "no repository given", remedy: null },
  { args: ["sweep"], error: `no git repository holds ${OUTSIDE_GIT}`, remedy: "run it from the main checkout" },
  {
    args: ["worker", "ls"],
    error: "outside herdr: $HC_TERMINAL_ID is not set",
    remedy: "run it in a terminal herdr started, where the Lead has an address"
  },
  {
    args: ["session", "name", "x", "--role", "lead"],
    error: "outside herdr: $HC_TERMINAL_ID is not set",
    remedy: "run it in a terminal herdr started, where the Lead has an address"
  },
  {
    args: ["worker", "plan", "#1"],
    error: "outside herdr: $HC_TERMINAL_ID is not set",
    remedy: "run it in a terminal herdr started, where the Lead has an address"
  },
  { args: ["session", "ls"], env: HERDR_DOWN.env, error: /herdr is down/, remedy: null },
  { args: ["worker", "start"], error: /--brief/, remedy: null },
  { args: ["worker", "line"], error: /--brief/, remedy: null },
  {
    args: ["lead", "start", "#1", "--name", "lead-1-x"],
    error: "outside herdr: $HC_TERMINAL_ID is not set",
    remedy: "run it in a terminal herdr started, where the Lead has an address"
  }
]

const TWO_WORDS = new Set(["pr", "worker", "lead", "session", "references"])
const nameOf = ({ args }: Stop): string => args.slice(0, TWO_WORDS.has(args[0] ?? "") ? 2 : 1).join(" ")

describe("dw-sdlc exit 2 under --json", () => {
  for (const stop of STOPS) {
    it(`${nameOf(stop)} prints { error, remedy, performed }, with no next`, () => {
      const run = runBin([...stop.args, "--json"], OUTSIDE_GIT, stop.env)
      assert.equal(run.status, 2, run.stderr)
      const document = JSON.parse(run.stdout)
      assert.deepEqual(Object.keys(document), ["error", "remedy", "performed"])
      assert.deepEqual(document.performed, [])
      if (typeof stop.error === "string") {
        assert.equal(document.error, stop.error)
      } else {
        assert.match(document.error, stop.error)
      }
      if (stop.remedy === undefined) {
        assert.equal(typeof document.remedy, "string")
      } else {
        assert.equal(document.remedy, stop.remedy)
      }
    })

    it(`${nameOf(stop)} prints the one line it always did without --json`, () => {
      const run = runBin(stop.args, OUTSIDE_GIT, stop.env)
      assert.equal(run.status, 2, run.stderr)
      assert.equal(run.stdout, "")
      assert.ok(lines(run.stderr)[0]?.startsWith(`dw-sdlc ${nameOf(stop)}: `), run.stderr)
    })
  }

  it("covers every command whose --help takes --json, and no other", () => {
    const listed = [...runBin(["--help"], OUTSIDE_GIT).stdout.matchAll(/^ {2}([a-z]+(?: [a-z]+)?) {2,}\S/gm)]
    const names = listed.map(([, name = ""]) => name)
    const takesJson = names.filter((name) =>
      runBin([...name.split(" "), "--help"], OUTSIDE_GIT).stdout.includes("--json")
    )
    assert.deepEqual(takesJson.toSorted(), STOPS.map(nameOf).toSorted())
  })

  it("names the Steps a Gate ran before it could not run, beside its own document", () => {
    const root = repo({
      files: { [COMMITTED_FILE]: { version: 1, gate: { steps: ["true", "dw-sdlc-no-such-command", "true"] } } }
    })
    const run = runBin(["gate", "--json"], root)
    assert.equal(run.status, 2)
    const document = JSON.parse(run.stdout)
    assert.equal(document.status, "error")
    assert.match(document.error, /dw-sdlc-no-such-command/)
    assert.equal(document.remedy, "install the command or fix gate.steps in the agentic config")
    assert.deepEqual(
      document.performed.map(({ command, status }: { command: string; status: string }) => [command, status]),
      [
        ["true", "pass"],
        ["dw-sdlc-no-such-command", "error"]
      ]
    )
    assert.equal(document.failures.length, 1)
  })

  it("names the script a Check ran when it cannot run under check --json", () => {
    const root = repo({
      files: {
        [COMMITTED_FILE]: {
          version: 1,
          gate: { checks: { run: [{ name: "lint", command: "dw-sdlc-no-such-command" }] } }
        }
      }
    })
    const run = runBin(["check", "lint", "--json"], root)
    assert.equal(run.status, 2)
    const document = JSON.parse(run.stdout)
    assert.match(document.error, /dw-sdlc-no-such-command/)
    assert.deepEqual(
      document.performed.map(({ kind, name, status }: { kind: string; name: string; status: string }) => [
        kind,
        name,
        status
      ]),
      [["check", "lint", "error"]]
    )
  })

  it("leaves a Gate document of any other status as it is", () => {
    const root = repo({ files: { [COMMITTED_FILE]: { version: 1, gate: { steps: ["exit 1"] } } } })
    const run = runBin(["gate", "--json"], root)
    assert.equal(run.status, 1)
    const document = JSON.parse(run.stdout)
    assert.ok(!("error" in document) && !("performed" in document))
  })

  it("answers a command that takes no --json as it always did", () => {
    const run = runBin(["config", "a.json", "b.json", "--json"], repo())
    assert.equal(run.status, 2)
    assert.equal(run.stdout, "")
  })
})
