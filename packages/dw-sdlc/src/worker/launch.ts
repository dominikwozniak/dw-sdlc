// What `worker start` and `lead start` share: a session started in a herdr terminal of its own beside the
// caller, its tab named, and the terminal read back until the session shows it took its first message.

import { setTimeout as sleep } from "node:timers/promises"

import { mainCheckout } from "../agentic-config.ts"
import { CannotRun } from "../cannot-run.ts"
import { type NextStep, stepsEnding } from "../next-step.ts"
import { lead, type Reading, readScreen, readTerminal, startTerminal } from "./herdr.ts"
import { type Named, nameTab } from "./tabs.ts"

/** hc names a terminal with 1-32 of a-z, 0-9, - and _. */
export const NAME = /^[a-z0-9][a-z0-9_-]{0,31}$/
/** The most seconds a start looks for the new tab in the window, beside the read-back. */
export const TAB_WAIT = 10
/** What a session reports once it has taken its first message, beside working. */
const TAKEN = new Set(["blocked", "done"])
/** How long the read-back waits between two reads of the terminal. */
const POLL_MS = 1000

/** Why the session, called `who`, can no longer take its first message, or undefined while it still may. */
function failure({ firstMessage, state, status }: Reading, who: string): string | undefined {
  if (firstMessage?.sent === false) {
    return firstMessage.reason ?? "herdr gave no reason"
  }
  if (state !== "live") {
    return "the terminal has finished"
  }
  return status === "error" ? `the ${who} reports its status as error` : undefined
}

/** The slash command `message` opens with, blank lines before it aside, undefined for one that opens with none. */
function commandOf(message: string): string | undefined {
  return /^\/\S+/.exec(message.trimStart())?.[0]
}

/** Whether `screen` shows Claude Code's refusal of `command`, a line of its own that names it. */
function refuses(screen: string, command: string): boolean {
  return screen.split("\n").some((line) => {
    const named = /^\W*Unknown command: (\S+)/.exec(line)?.[1]
    return named === command || named === `${command}.`
  })
}

/**
 * The terminal at `address` as `hc get` reports it, `refused` when its screen shows the refusal of the
 * slash `command` its first message opened with, or why it could not be read.
 */
function readBack(address: string, command: string | undefined): (Reading & { refused: boolean }) | { unread: string } {
  try {
    const reading = readTerminal(address)
    if ("gone" in reading) {
      return { unread: reading.gone }
    }
    const unsettled = reading.status === "idle" || reading.status === "working"
    const refused = command !== undefined && unsettled && refuses(readScreen(address), command)
    return { ...reading, refused }
  } catch (error) {
    if (error instanceof CannotRun) {
      return { unread: error.message }
    }
    throw error
  }
}

/**
 * Reads the terminal until the session shows work, for up to `wait` seconds; why it did not, or undefined once
 * it did. A slash command Claude Code does not know reads working for a moment, then idle just before the
 * refusal is on the screen, so for a `message` that opens with one, working counts once two reads in a row say it.
 */
async function delivery(address: string, message: string, wait: number, who: string): Promise<string | undefined> {
  const deadline = Date.now() + wait * 1000
  const command = commandOf(message)
  let worked = false
  for (;;) {
    const reading = readBack(address, command)
    // The session is running by now, so a failed read is a message not confirmed, never a start that did not happen.
    if ("unread" in reading) {
      return `the terminal could not be read back: ${reading.unread}`
    }
    const failed = failure(reading, who)
    if (failed !== undefined) {
      return failed
    }
    if (reading.refused) {
      return `Claude Code answered Unknown command: ${command}, so the ${who} does nothing`
    }
    const working = reading.status === "working"
    if (TAKEN.has(reading.status ?? "") || (working && (worked || command === undefined))) {
      return undefined
    }
    worked = working
    if (!working && Date.now() >= deadline) {
      return `the ${who} showed no sign of work within ${wait} s`
    }
    await sleep(POLL_MS)
  }
}

/** The terminal a start runs in, and the herdr space it sits in, if it sits in one. */
export type Caller = { id: string; space: string | undefined; labels: Record<string, string> }

/**
 * The terminal a command that starts a `who` runs in. The one rule of every command that starts a session:
 * it refuses outside herdr, in a Worker, whose terminal carries the label role=worker, and in a linked
 * worktree of `checkout`. The Worker comes first: a Worker works in a linked worktree itself.
 */
export function startingCaller(command: string, who: "Lead" | "Worker", checkout: string): Caller {
  const id = lead()
  const reading = readTerminal(id)
  if ("gone" in reading) {
    throw new CannotRun(reading.gone)
  }
  if (reading.role === "worker") {
    throw new CannotRun(
      `in a Worker, ${id}: a Worker starts no session`,
      `end your turn and ask the Lead, or the dev in this terminal, to start the ${who}`
    )
  }
  const main = mainCheckout(checkout)
  if (main !== undefined) {
    throw new CannotRun(
      `in a linked worktree, ${checkout}: ${command} starts a ${who} from the main checkout only`,
      `run it from the main checkout, ${main}, or start the ${who} there by hand`
    )
  }
  return { id, space: reading.space, labels: reading.labels }
}

/** The values of the `role` label herdr terminals carry. */
export const ROLES = ["lead", "worker"] as const
export type Role = (typeof ROLES)[number]

export type Launch = {
  name: string
  /** The `role` label of the new terminal. */
  role: Role
  /** The herdr space of the caller, which the new terminal joins; none leaves the tab alone. */
  space: string | undefined
  /** Labels beside `role` and the space, set when the terminal starts. */
  labels?: Record<string, string>
  /** The folder it starts in. */
  cwd: string
  /** The program and its arguments, its first message last. */
  argv: string[]
  /** The most seconds the read-back waits. */
  wait: number
}

export type Launched = { address: string; tab: "none" | "renamed" | "kept"; reason: string | undefined }

/**
 * Runs `hc run` once for `launch`, outliving its caller, then names the tab and reads the terminal back side
 * by side. It never sends the first message again; `reason` says why the session did not take it.
 */
export async function launch(
  command: string,
  { name, role, space, labels: extra = {}, cwd, argv, wait }: Launch
): Promise<Launched> {
  const labels = { role, ...(space === undefined ? {} : { "herdr.space": space }), ...extra }
  const address = startTerminal({ name, labels, cwd, argv })
  // Side by side, so the wait for the tab overlaps the wait for the session to start.
  const naming: Promise<"none" | Named> =
    space === undefined ? Promise.resolve("none") : nameTab(address, name, Math.min(TAB_WAIT, wait))
  const [named, reason] = await Promise.all([
    naming,
    delivery(address, argv.at(-1) ?? "", wait, role === "lead" ? "Lead" : "Worker")
  ])
  if (typeof named === "object") {
    process.stderr.write(`dw-sdlc ${command}: warning: ${named.kept}\n`)
  }
  return { address, tab: typeof named === "object" ? "kept" : named, reason }
}

/**
 * The line that says a started session did not take its first message, and how to recover: the `next` steps
 * when the command answers them, else a sentence naming the `message` that must not be sent again.
 */
export function undelivered(
  command: string,
  name: string,
  address: string,
  reason: string,
  message: string,
  next?: NextStep[]
): string {
  const head = `dw-sdlc ${command}: ${name} (${address}) started but its first message was not delivered: ${reason}`
  return next === undefined
    ? `${head} — run hc read ${address} to see why; do not send the ${message} again before you have read it\n`
    : `${head}${stepsEnding(next)}\n`
}
