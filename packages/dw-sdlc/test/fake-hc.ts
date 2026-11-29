// A stand-in for `hc` and `herdr-app` on a test's PATH, run as `fake-hc.ts <dir> <tool> <args...>`: it logs
// the args to `<dir>/<tool>.jsonl` and answers from `<dir>/scenario.json` by a call's first two words, else
// its first, a list served in order. An `hc label` that exits 0 shows in later `hc get`s of that terminal.

import { spawnSync } from "node:child_process"
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import type { Reply, Scenario } from "./hc-harness.ts"

const [dir = "", tool = "", ...args] = process.argv.slice(2)
const table = (JSON.parse(readFileSync(join(dir, "scenario.json"), "utf8")) as Scenario)[tool as keyof Scenario] ?? {}

/** The table key a call is answered by, undefined when the scenario names none. */
function keyOf(words: string[]): string | undefined {
  return [words.slice(0, 2).join(" "), words[0] ?? ""].find((key) => key in table)
}

const log = join(dir, `${tool}.jsonl`)
const earlier = existsSync(log)
  ? readFileSync(log, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line) as string[])
  : []
appendFileSync(log, `${JSON.stringify(args)}\n`)

const key = keyOf(args)
let reply: Reply
if (key === undefined) {
  reply = { exit: 99, stderr: `fake ${tool}: no scenario for ${JSON.stringify(args.slice(0, 2).join(" "))}\n` }
} else {
  const answer = table[key] as Reply | Reply[]
  const served = earlier.filter((words) => keyOf(words) === key).length
  reply = Array.isArray(answer)
    ? (answer[served] ?? {
        exit: 99,
        stderr: `fake ${tool}: no reply left for ${JSON.stringify(key)} call ${served + 1}\n`
      })
    : answer
}
if (reply.kill !== undefined) {
  process.kill(reply.kill, "SIGKILL")
}
if (reply.run !== undefined) {
  const [command = "", ...rest] = reply.run
  const ran = spawnSync(command, rest, { encoding: "utf8" })
  if (ran.status !== 0) {
    reply = {
      exit: 99,
      stderr: `fake ${tool}: ${reply.run.join(" ")} failed: ${ran.stderr}${ran.error?.message ?? ""}\n`
    }
  }
}

/** The labels each `hc label` set on a terminal, by address: a value, or null for one it removed. */
type Changed = Record<string, Record<string, string | null>>

const LABELS = join(dir, "labels.json")
const changed = (existsSync(LABELS) ? JSON.parse(readFileSync(LABELS, "utf8")) : {}) as Changed
const [verb, address = ""] = args
if (tool === "hc" && verb === "label" && (reply.exit ?? 0) === 0) {
  const set = { ...changed[address] }
  for (const pair of args.slice(2)) {
    const at = pair.indexOf("=")
    set[pair.slice(0, at)] = pair.slice(at + 1) || null
  }
  changed[address] = set
  writeFileSync(LABELS, JSON.stringify(changed))
}
const kept = changed[address]
if (tool === "hc" && verb === "get" && kept !== undefined && reply.stdout !== undefined) {
  const shown = JSON.parse(reply.stdout) as { labels?: Record<string, string> }
  const labels: Record<string, string> = { ...shown.labels }
  for (const [label, value] of Object.entries(kept)) {
    if (value === null) {
      delete labels[label]
    } else {
      labels[label] = value
    }
  }
  reply = { ...reply, stdout: JSON.stringify({ ...shown, labels }) }
}
process.stdout.write(reply.stdout ?? "")
process.stderr.write(reply.stderr ?? "")
process.exitCode = reply.exit ?? 0
