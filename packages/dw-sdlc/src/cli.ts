#!/usr/bin/env node
// The `dw-sdlc` bin: one row per subcommand, each a module under `commands/`. A plugin's hook or skill
// reaches it through the plugin's `dw-sdlc` link.

import { CannotRun, messageOf, stopDocument } from "./cannot-run.ts"
import * as check from "./commands/check.ts"
import * as config from "./commands/config.ts"
import * as doctor from "./commands/doctor.ts"
import * as gate from "./commands/gate.ts"
import * as leadStart from "./commands/lead-start.ts"
import * as prContext from "./commands/pr-context.ts"
import * as prOpen from "./commands/pr-open.ts"
import * as prReview from "./commands/pr-review.ts"
import * as prShip from "./commands/pr-ship.ts"
import * as primitives from "./commands/primitives.ts"
import * as recap from "./commands/recap.ts"
import * as referencesAdd from "./commands/references-add.ts"
import * as referencesInspect from "./commands/references-inspect.ts"
import * as referencesSetup from "./commands/references-setup.ts"
import * as referencesSync from "./commands/references-sync.ts"
import * as sessionLs from "./commands/session-ls.ts"
import * as sessionName from "./commands/session-name.ts"
import * as setup from "./commands/setup.ts"
import * as sweep from "./commands/sweep.ts"
import * as workerLine from "./commands/worker-line.ts"
import * as workerLs from "./commands/worker-ls.ts"
import * as workerPlan from "./commands/worker-plan.ts"
import * as workerReport from "./commands/worker-report.ts"
import * as workerResume from "./commands/worker-resume.ts"
import * as workerStart from "./commands/worker-start.ts"

/** `run` takes the arguments after the subcommand's name and returns the exit code, or throws `CannotRun`. */
type Command = { summary: string; run: (argv: string[]) => number | Promise<number> }

const COMMANDS = new Map<string, Command>([
  ["gate", gate],
  ["check", check],
  ["primitives", primitives],
  ["setup", setup],
  ["doctor", doctor],
  ["config", config],
  ["references inspect", referencesInspect],
  ["references add", referencesAdd],
  ["references sync", referencesSync],
  ["references setup", referencesSetup],
  ["pr context", prContext],
  ["pr open", prOpen],
  ["pr review", prReview],
  ["pr ship", prShip],
  ["recap", recap],
  ["sweep", sweep],
  ["worker start", workerStart],
  ["worker line", workerLine],
  ["worker ls", workerLs],
  ["worker plan", workerPlan],
  ["worker report", workerReport],
  ["worker resume", workerResume],
  ["lead start", leadStart],
  ["session name", sessionName],
  ["session ls", sessionLs]
])

/** The commands that take `--json`, which answer exit 2 as one document too. */
const JSON_COMMANDS = new Set([
  "gate",
  "check",
  "doctor",
  "setup",
  "primitives",
  "pr context",
  "pr open",
  "pr review",
  "pr ship",
  "references inspect",
  "references add",
  "recap",
  "sweep",
  "worker start",
  "worker line",
  "worker ls",
  "worker plan",
  "lead start",
  "session name",
  "session ls"
])

/** The command `argv` names, and the arguments after its name. */
function nameOf(argv: string[]): { name: string; words: number } {
  const [first, second] = argv
  // A two-word name, as `references sync`, before its first word alone.
  const words = second !== undefined && COMMANDS.has(`${first} ${second}`) ? 2 : 1
  return { name: argv.slice(0, words).join(" "), words }
}

/** Whether the call asks `name` for `--json`: the flag before any `--`, on a command that takes it. */
function wantsJson(name: string, args: string[]): boolean {
  const end = args.indexOf("--")
  return JSON_COMMANDS.has(name) && (end === -1 ? args : args.slice(0, end)).includes("--json")
}

/** Prints the document of a stop on stdout when the call asked `name` for `--json`. */
function printStopDocument(
  name: string,
  args: string[],
  message: string,
  remedy?: string,
  performed?: readonly unknown[]
) {
  if (wantsJson(name, args)) {
    process.stdout.write(`${JSON.stringify(stopDocument(message, remedy, performed), null, 2)}\n`)
  }
}

function usage(): string {
  const width = Math.max(...[...COMMANDS.keys()].map((name) => name.length)) + 2
  const rows = [...COMMANDS].map(([name, { summary }]) => `  ${name.padEnd(width)}${summary}`)
  return `Usage: dw-sdlc <command> [options]\n\nCommands:\n${rows.join("\n")}\n\nRun dw-sdlc <command> --help for its options.`
}

/** What the bin prints for `error`, which stopped `command`: the problem, its remedy, the lines after it. */
function stopText(command: string, { message, remedy, detail }: CannotRun): string {
  const line = `dw-sdlc ${command}: ${message}${remedy === undefined ? "" : ` — ${remedy}`}\n`
  return detail.after === undefined ? line : `${line}${detail.after}\n`
}

/** `dw-sdlc <argv>`: the command's exit code, or 2 with its line when it throws `CannotRun`. */
export function dispatch(argv: string[]): number | Promise<number> {
  const [first] = argv
  if (first === "--help" || first === "-h") {
    process.stdout.write(`${usage()}\n`)
    return 0
  }
  const { name, words } = nameOf(argv)
  const command = COMMANDS.get(name)
  if (command === undefined) {
    const problem = first === undefined ? "no command given" : `unknown command ${JSON.stringify(first)}`
    process.stderr.write(`dw-sdlc: ${problem}\n\n${usage()}\n`)
    return 2
  }
  const stopped = (error: unknown): number => {
    if (!(error instanceof CannotRun)) {
      throw error
    }
    process.stderr.write(stopText(name, error))
    printStopDocument(name, argv.slice(words), error.message, error.remedy, error.detail.performed)
    return 2
  }
  try {
    const code = command.run(argv.slice(words))
    return typeof code === "number" ? code : code.catch(stopped)
  } catch (error) {
    return stopped(error)
  }
}

if (import.meta.main) {
  try {
    process.exitCode = await dispatch(process.argv.slice(2))
  } catch (error) {
    // What no command answered for stopped it before a verdict: exit 1 would read as one.
    process.stderr.write(`dw-sdlc: ${messageOf(error)}\n`)
    const argv = process.argv.slice(2)
    const { name, words } = nameOf(argv)
    printStopDocument(name, argv.slice(words), messageOf(error))
    process.exitCode = 2
  }
}
