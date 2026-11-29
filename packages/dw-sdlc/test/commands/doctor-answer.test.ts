// The doctor's answer: its lines as `{ level, check, text, remedy? }`, `next` as the first FAIL's remedy, and the
// plain output ending with the steps of `next`. The bin is spawned on a throwaway repository, on a machine whose
// `claude`, `jq` and shell are scripts, so a run sees a FAIL, only WARNs or none whatever the host holds.

import assert from "node:assert/strict"
import { chmodSync } from "node:fs"
import { join } from "node:path"
import { describe, it } from "node:test"

import { nextSteps, render } from "../../src/commands/doctor.ts"
import { initRepo, lines, REPO_ROOT, runBin, scratch, write, writeJson } from "../harness.ts"

type Line = { level: string; check: string; text: string; remedy?: string }
type Answer = { lines: Line[]; next: unknown[] }

function script(path: string, body: string): void {
  write(path, `#!/bin/sh\n${body}\n`)
  chmodSync(path, 0o755)
}

type Machine = { env: NodeJS.ProcessEnv; home: string }

/** A machine where every line passes or does not apply; `signing` false leaves commit signing off. */
function machine({ jq = true, signing = true }: { jq?: boolean; signing?: boolean } = {}): Machine {
  const dir = scratch("doctor-machine")
  const plugin = join(REPO_ROOT, "plugins", "sdlc")
  script(join(dir, "bin", "jq"), jq ? 'echo "jq-1.7"' : "exit 1")
  script(
    join(dir, "bin", "claude"),
    `echo '[{"id":"sdlc@dw-sdlc","version":"0.1.0","scope":"user","enabled":true,"installPath":"${plugin}"}]'`
  )
  script(join(dir, "bin", "safe-chain"), "exit 0")
  script(join(dir, "shims", ".safe-chain", "npm"), "exit 0")
  // The agent's shell is a login shell; this one drops -l, so no profile rewrites PATH.
  script(join(dir, "shell"), 'shift\nexec /bin/sh "$@"')
  const gitConfig = join(dir, "gitconfig")
  write(gitConfig, signing ? "[commit]\n\tgpgsign = true\n" : "")
  const home = scratch("doctor-home")
  writeJson(join(home, ".claude", "plugins", "known_marketplaces.json"), {
    "dw-sdlc": { source: { source: "directory", path: REPO_ROOT } }
  })
  const path = [join(dir, "shims", ".safe-chain"), join(dir, "bin"), "/usr/bin", "/bin"].join(":")
  return { env: { PATH: path, SHELL: join(dir, "shell"), GIT_CONFIG_GLOBAL: gitConfig }, home }
}

function doctor(on: Machine, repository: string, ...flags: string[]): ReturnType<typeof runBin> {
  return runBin(["doctor", "--root", repository, "--home", on.home, ...flags], REPO_ROOT, on.env)
}

function answer(on: Machine, repository: string): { status: number; json: Answer } {
  const run = doctor(on, repository, "--json")
  return { status: run.status, json: JSON.parse(run.stdout) as Answer }
}

const levels = (json: Answer, level: string): string[] =>
  json.lines.filter((line) => line.level === level).map((line) => line.check)

describe("doctor --json and the plain answer", () => {
  it("with no FAIL and no WARN: exit 0, every line in its shape, an empty next, the plain output on its lines", () => {
    const on = machine()
    const repository = initRepo(scratch("doctor-repo"))
    const { status, json } = answer(on, repository)
    assert.equal(status, 0)
    assert.deepEqual(levels(json, "WARN").concat(levels(json, "FAIL")), [])
    assert.deepEqual(json.next, [])
    assert.deepEqual(
      json.lines.map((line) => line.check),
      [
        "jq",
        "plugin",
        "package",
        "bin",
        "sessions",
        "hc",
        "rtk",
        "safe chain",
        "pnpm release age",
        "commit signing",
        "config"
      ]
    )
    for (const line of json.lines) {
      assert.deepEqual(
        Object.keys(line).filter((key) => key !== "remedy"),
        ["level", "check", "text"]
      )
    }
    const plain = lines(doctor(on, repository).stdout)
    assert.equal(plain.length, json.lines.length)
    assert.ok(
      plain.every((line) => /^(PASS|INFO) /.test(line)),
      plain.join("\n")
    )
  })

  it("with only WARNs: exit 0, the remedy beside each WARN, an empty next", () => {
    const on = machine({ signing: false })
    const repository = initRepo(scratch("doctor-repo"))
    const { status, json } = answer(on, repository)
    assert.equal(status, 0)
    assert.deepEqual(levels(json, "WARN"), ["commit signing"])
    assert.deepEqual(levels(json, "FAIL"), [])
    assert.deepEqual(
      json.lines.find((line) => line.check === "commit signing"),
      {
        level: "WARN",
        check: "commit signing",
        text: "commit.gpgsign is off, so commits go out unsigned",
        remedy: "git config --global commit.gpgsign true"
      }
    )
    assert.deepEqual(json.next, [])
    const plain = lines(doctor(on, repository).stdout)
    assert.match(
      plain.find((line) => line.startsWith("WARN")) ?? "",
      /^WARN {2}commit signing {4}commit\.gpgsign is off, so commits go out unsigned — git config --global commit\.gpgsign true$/
    )
    assert.ok(
      plain.every((line) => !line.startsWith("next")),
      "no step without a FAIL"
    )
  })

  it("with a FAIL: exit 1, next the remedy of the first FAIL, the plain output ending with it", () => {
    const on = machine({ jq: false, signing: false })
    const repository = initRepo(scratch("doctor-repo"))
    writeJson(join(repository, ".ai", "agentic.config.json"), { guardrails: { forcePush: "allow" } })
    const { status, json } = answer(on, repository)
    assert.equal(status, 1)
    assert.deepEqual(levels(json, "FAIL"), ["jq", "config"], "two FAILs, so next names the first")
    const jq = json.lines.find((line) => line.check === "jq")
    assert.equal(jq?.remedy, "install jq from https://jqlang.org/download/")
    assert.deepEqual(json.next, [{ by: "dev", run: "install jq from https://jqlang.org/download/" }])

    const run = doctor(on, repository)
    assert.equal(run.status, 1)
    const plain = lines(run.stdout)
    assert.equal(plain.at(-1), "next — dev: install jq from https://jqlang.org/download/")
    assert.equal(plain.length, json.lines.length + 1)
  })

  it("every FAIL line a machine can show carries its remedy", () => {
    const on = machine({ jq: false })
    const { json } = answer(on, initRepo(scratch("doctor-repo")))
    for (const line of json.lines.filter((entry) => entry.level === "FAIL")) {
      assert.equal(typeof line.remedy, "string", line.check)
    }
  })

  it("exits 2 under --json with { error, remedy, performed } when --root names no directory", () => {
    const run = runBin(["doctor", "--root", "/no/such/directory", "--json"], REPO_ROOT)
    assert.equal(run.status, 2)
    assert.deepEqual(JSON.parse(run.stdout), {
      error: "--root /no/such/directory is not a directory",
      remedy: "pass --root a directory inside the repository",
      performed: []
    })
  })

  it("--help states --json, the answer, the lines and the exit codes", () => {
    const { stdout, status } = runBin(["doctor", "--help"], REPO_ROOT)
    assert.equal(status, 0)
    assert.match(stdout, /--json/)
    assert.match(stdout, /\{ lines: \[\{ level, check, text, remedy\? \}\], next: \[\{ by: "dev", run \}\] \}/)
    assert.match(stdout, /Exit 0 without a FAIL, 1 with one, 2 when --root names no directory/)
    for (const check of ["package", "bin", "sessions", "hc"]) {
      assert.match(stdout, new RegExp(`^ {2}${check} `, "m"))
    }
  })
})

describe("nextSteps", () => {
  it("is the remedy of the first FAIL, and empty without one", () => {
    assert.deepEqual(
      nextSteps([
        { name: "a", level: "WARN", detail: "x", remedy: "do a" },
        { name: "b", level: "FAIL", detail: "x", remedy: "do b" },
        { name: "c", level: "FAIL", detail: "x", remedy: "do c" }
      ]),
      [{ by: "dev", run: "do b" }]
    )
    assert.deepEqual(nextSteps([{ name: "a", level: "WARN", detail: "x", remedy: "do a" }]), [])
  })
})

describe("render", () => {
  it("puts a line's remedy after its text", () => {
    assert.equal(
      render([{ name: "jq", level: "FAIL", detail: "missing", remedy: "install jq" }]),
      "FAIL  jq                missing — install jq"
    )
  })
})
