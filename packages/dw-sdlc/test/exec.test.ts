// How the package runs a short-lived child process: stopped at its limit, no git prompt, room for a long
// answer, and a tool's own exit left to its caller.

import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { chmodSync, existsSync, readFileSync } from "node:fs"
import { delimiter, join } from "node:path"
import { describe, it } from "node:test"

import { realProbe } from "../src/commands/doctor.ts"
import { exec, signalGroup, TimedOut } from "../src/exec.ts"
import { lines, repo, runBin, scratch, until, write } from "./harness.ts"

/** Long enough for the git calls ahead of the tool on a busy runner, short enough to wait out. */
const LIMIT = "2000"

/** Whether process `pid` is gone within `withinMs`: a killed child stays a zombie until it is reaped. */
function gone(pid: number, withinMs = 2000): boolean {
  const deadline = performance.now() + withinMs
  for (;;) {
    try {
      process.kill(pid, 0)
    } catch {
      return true
    }
    if (performance.now() >= deadline) {
      return false
    }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50)
  }
}

/** An environment with `tool` first on PATH, one that never answers, and a limit reached quickly. */
function hanging(tool: string, over: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const dir = scratch("hanging")
  const bin = join(dir, tool)
  write(bin, "#!/bin/sh\nexec sleep 30\n")
  chmodSync(bin, 0o755)
  return { PATH: `${dir}${delimiter}${process.env.PATH ?? ""}`, DW_SDLC_LIMIT_MS: LIMIT, ...over }
}

/** How long a stopped child may take to die on a loaded machine. */
const GONE_MS = 10_000

/** The first limit a child-stop run tries, and the last, doubling in between. */
const FIRST_LIMIT_MS = 500
const LAST_LIMIT_MS = 16_000

/** The child outlives the last limit and the wait for it to die, so a child left running shows as running. */
const CHILD_SLEEP_S = (LAST_LIMIT_MS + GONE_MS) / 1000 + 30

/**
 * The pid a child of the tool wrote before `exec` stopped the tool at its limit, 0 when none did. A run whose
 * limit passed before the child wrote its pid says nothing of `exec`, so it runs again with the limit doubled.
 */
function stoppedChildPid(around: (child: string) => string): number {
  for (let limitMs = FIRST_LIMIT_MS; ; limitMs *= 2) {
    const pidFile = join(scratch("child"), "pid")
    const child = `sh -c 'echo $$ > "$0"; exec sleep ${CHILD_SLEEP_S}' "${pidFile}"`
    assert.throws(
      () => exec("sh", ["-c", around(child)], { limitMs }),
      (error: unknown) => error instanceof TimedOut
    )
    const written = existsSync(pidFile) ? readFileSync(pidFile, "utf8") : ""
    if (written !== "" || limitMs >= LAST_LIMIT_MS) {
      return Number(written)
    }
  }
}

type Listed = { pgid: number; uid: number; state: string }

/** Every process `ps` lists, with its group, its owner and its state, Z for one that waits to be reaped. */
function processes(): Listed[] {
  return lines(exec("ps", ["-A", "-o", "pgid=,uid=,stat="]).stdout).map((line) => {
    const [pgid = "", uid = "", state = ""] = line.trim().split(/\s+/)
    return { pgid: Number(pgid), uid: Number(uid), state }
  })
}

/** A group with a live process and none of this user's, which this process may not signal; undefined when none is. */
function foreignGroup(): number | undefined {
  const listed = processes()
  const uid = process.getuid?.()
  return listed.find(
    ({ pgid, state }) =>
      pgid > 1 && !state.startsWith("Z") && listed.every((other) => other.pgid !== pgid || other.uid !== uid)
  )?.pgid
}

describe("exec", () => {
  it("stops a tool past its limit and names it", () => {
    const started = performance.now()
    assert.throws(
      () => exec("sleep", ["30"], { limitMs: 100 }),
      (error: unknown) => {
        assert.ok(error instanceof TimedOut)
        assert.equal(error.message, "sleep 30 did not answer within 0.1 s")
        return true
      }
    )
    assert.ok(performance.now() - started < 5000, "the tool was stopped at its limit")
  })

  it("stops a tool that ignores SIGTERM at its limit", () => {
    const started = performance.now()
    assert.throws(
      () => exec("sh", ["-c", "trap '' TERM; sleep 6"], { limitMs: 300 }),
      (error: unknown) => error instanceof TimedOut
    )
    assert.ok(performance.now() - started < 3000, "the tool was killed at its limit, not when it chose to exit")
  })

  for (const [shape, around] of [
    ["in the foreground", (child: string) => `${child}; true`],
    ["in the background", (child: string) => `${child} & wait`],
    ["left behind by a shell that exits", (child: string) => `${child} &`]
  ] as const) {
    it(`stops a child of the tool ${shape} with it`, () => {
      let pid: number | undefined
      try {
        pid = stoppedChildPid(around)
        assert.ok(Number.isInteger(pid) && pid > 0, "the child wrote its pid")
        assert.ok(gone(pid, GONE_MS), `the child ${pid} is still running`)
      } finally {
        if (pid !== undefined && pid > 0 && !gone(pid, 0)) {
          process.kill(pid, "SIGKILL")
        }
      }
    })
  }

  it("names a long command by its start, on one line", () => {
    assert.throws(
      () => exec("sh", ["-c", `\n\nexec sleep 30\n# ${"x".repeat(200)}`], { limitMs: 100 }),
      (error: unknown) => {
        assert.ok(error instanceof TimedOut)
        assert.ok(!error.message.includes("\n"), error.message)
        assert.ok(error.message.length < 130, error.message)
        return true
      }
    )
  })

  it("tells git no one can answer a prompt, over the environment it is given", () => {
    const script = 'printf "%s %s" "$GIT_TERMINAL_PROMPT" "$GIVEN"'
    assert.equal(exec("sh", ["-c", script], { env: { GIVEN: "kept", PATH: process.env.PATH } }).stdout, "0 kept")
  })

  it("holds an answer past the default buffer of 1 MiB", () => {
    const { status, stdout } = exec(process.execPath, ["-e", 'process.stdout.write("x".repeat(2 * 1024 * 1024))'])
    assert.equal(status, 0)
    assert.equal(stdout.length, 2 * 1024 * 1024)
  })

  it("feeds `input` and runs from `cwd`", () => {
    assert.equal(exec("cat", [], { input: "fed" }).stdout, "fed")
    assert.equal(exec("pwd", ["-P"], { cwd: "/" }).stdout.trim(), "/")
  })

  it("leaves a tool's own exit and a missing tool to the caller", () => {
    assert.equal(exec("sh", ["-c", "exit 3"]).status, 3)
    const missing = exec("no-such-tool-anywhere", [])
    assert.ok(missing.error !== undefined && "code" in missing.error && missing.error.code === "ENOENT")
  })
})

describe("signalGroup", () => {
  it("does nothing to a group whose processes have all exited but wait to be reaped", async () => {
    // perl forks a child that leads a group of its own and exits; perl never reaps it.
    const script = '$| = 1; my $pid = fork; if ($pid == 0) { setpgrp(0, 0); exit 0 } print "$pid\\n"; sleep 60'
    const parent = spawn("perl", ["-e", script], { stdio: ["ignore", "pipe", "inherit"] })
    try {
      const pid = Number(
        await new Promise<string>((resolve) => parent.stdout.once("data", (data) => resolve(String(data))))
      )
      await until(() => processes().some(({ pgid, state }) => pgid === pid && state.startsWith("Z")))
      assert.deepEqual(
        processes()
          .filter(({ pgid }) => pgid === pid)
          .map(({ state }) => state[0]),
        ["Z"],
        "the group holds the one exited child"
      )
      if (process.platform === "darwin") {
        assert.throws(() => process.kill(-pid, "SIGKILL"), { code: "EPERM" }, "macOS answers EPERM for such a group")
      }
      signalGroup(pid, "SIGKILL")
    } finally {
      parent.kill("SIGKILL")
    }
  })

  it("does nothing to a group that is gone", () => {
    signalGroup(exec("true", []).pid, "SIGKILL")
  })

  it("fails on a live group it may not signal", (t) => {
    const pgid = process.getuid?.() === 0 ? undefined : foreignGroup()
    if (pgid === undefined) {
      t.skip("no live group of another user to signal")
      return
    }
    // SIGCONT changes nothing for a process that is not stopped, should the kill reach it.
    assert.throws(() => signalGroup(pgid, "SIGCONT"), { code: "EPERM" })
  })
})

describe("dw-sdlc when a tool it runs hangs", () => {
  it("exits 2 from pr ship, naming gh and the remedy", () => {
    const run = runBin(["pr", "ship", "40", "-R", "owner/name"], repo(), hanging("gh", { GH_HOST: "" }))
    assert.equal(run.status, 2, run.stderr)
    assert.deepEqual(lines(run.stderr), [
      "dw-sdlc pr ship: gh auth status --active --hostname github.com did not answer within 2 s — check gh auth status and the network, then call again"
    ])
  })

  it("exits 2 from worker ls, naming hc", () => {
    const run = runBin(["worker", "ls"], repo(), hanging("hc", { HC_TERMINAL_ID: "t1" }))
    assert.equal(run.status, 2, run.stderr)
    assert.match(run.stderr, /^dw-sdlc worker ls: hc .* did not answer within 2 s/)
  })

  it("leaves a doctor's probe answering as a tool that could not run, so the other checks still report", () => {
    process.env.DW_SDLC_LIMIT_MS = "100"
    try {
      assert.deepEqual(realProbe.run("sleep", ["30"]), { status: 127, stdout: "" })
      assert.equal(realProbe.shell("exec sleep 30"), "")
    } finally {
      delete process.env.DW_SDLC_LIMIT_MS
    }
  })
})
