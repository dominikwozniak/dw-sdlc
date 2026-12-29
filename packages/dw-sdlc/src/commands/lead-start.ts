// `dw-sdlc lead start`: names and starts the next session as a Lead in a herdr terminal of its own, beside the
// caller and outliving it, from the tickets the dev hands over, on the command the config names for a Worker,
// without what makes it unsafe or isolated. Its dry run says whether a Lead can start and starts nothing.

import { repositoryRoot, resolveConfig } from "../agentic-config.ts"
import { CannotRun, readArgs, usageError } from "../cannot-run.ts"
import { type First, leadName, readTickets } from "../lead-tickets.ts"
import { type NextStep, stepsEnding } from "../next-step.ts"
import { sessionConfig } from "../session-config.ts"
import { shellLine } from "../shell-line.ts"
import { wholeNumber } from "../worker/herdr.ts"
import { launch, NAME, startingCaller, TAB_WAIT, undelivered } from "../worker/launch.ts"

export const summary = "name and start the next session as a Lead from tickets in a herdr terminal of its own"

const USAGE = `Usage: dw-sdlc lead start <tickets...> [--name <name>] [--dry-run] [--wait <seconds>] [--json]
       dw-sdlc lead start --dry-run [--json]

Names a Lead from the tickets and starts it in the background, the session after this one. The tickets are
the ones /sdlc-delegate takes: '#525' '#530:opus/high', a spec's path, a Brief file's path, and after them a
model or an effort as words, such as fable xhigh. Quote a ticket as '#525', or write the number alone, since a
shell reads an unquoted # as a comment. The first message is /sdlc-delegate with the tickets.

The first ticket names the Lead: an issue lead-<n>-<slug>, the slug the first words of its title, read with
gh; a Brief file, whose name starts with worker-, its file name with lead- in the place of worker-; any other
path is a spec, lead-<slug> from its first heading, else from its file name. --name wins, 1-32 of a-z, 0-9,
- and _, and reads nothing.

It runs hc run with the name, the label role=lead, --outlive-parent and the main checkout as the folder, then
worker.command of the config with the first message. It drops --dangerously-skip-permissions from the
command, since a session never starts another that skips them, and any --worktree or -w with its name, since
a Lead works in the main checkout. worker.command is split on whitespace, so it holds no quoted word. When the
caller sits in a herdr space the Lead joins it, and its tab, which herdr numbers, takes the Lead's name: the
window lists the tab a moment after hc run, so the command looks for it for up to ${TAB_WAIT} seconds, or
--wait when shorter, while it reads the terminal back.

It reads the terminal back for up to --wait seconds (default 30), until the Lead shows work: its status
turns working, blocked or done, working on two reads a second apart. It fails when herdr reports the first
message as unsent, the terminal has ended, the Lead reports an error, Claude Code refuses /sdlc-delegate as
an unknown command, or the Lead is still idle or silent when the time is up. It never sends the first
message again: read the terminal with hc read first.

It refuses outside herdr ($HC_TERMINAL_ID unset), in a Worker (the caller's terminal carries the label
role=worker) and in a linked worktree, where a Lead cannot start its Workers. Each refusal is exit 2 with a
remedy.

--dry-run starts nothing and answers whether a Lead can start. details holds canStart, reason when it is
false (what a start would refuse with), name, prompt (the first message) and the config a Brief rests on:
footprint, worker, gate and, under footprint local, briefDir. next is the start, { by: "agent", run: "dw-sdlc
lead start <tickets> --json" }, when canStart; else the Worker's start line through dw-sdlc worker line: a run
step for a Brief file ticket, a do step to write the Brief first for any other. A dry run with no ticket, for
work not yet filed, answers canStart, reason and the config, with no name, no prompt and, when canStart, no
step.

One line, or one JSON document with --json. A real start answers { name, address, prompt, command, cwd,
delivered, reason?, tab, next }.

Exit 0 started and delivered, or the dry run answered; 1 started but not delivered; 2 when it cannot run, and
for a bad argument, also under --dry-run, where an issue whose title gh cannot read still answers canStart, with
no name and the problem in details.nameProblem.
Under --json exit 2 prints { error, remedy, performed } on stdout; performed is empty, except when hc run
answered no address: it lists that hc run, for a terminal may stand, so check hc ls before a retry.`

const DEFAULT_WAIT = 30
/** What a session started by a session never carries: it would run with no permission check. */
const UNSAFE = "--dangerously-skip-permissions"
/** The flags that put a Claude Code session in a worktree of its own, each taking an optional name. */
const WORKTREE = new Set(["--worktree", "-w"])

type Cli = {
  help: false
  words: string[]
  first: First | undefined
  name: string | undefined
  dryRun: boolean
  wait: number
  json: boolean
}

function parseCli(argv: string[]): Cli | { help: true } {
  const { values, positionals } = readArgs(
    {
      args: argv,
      allowPositionals: true,
      options: {
        help: { type: "boolean", short: "h" },
        json: { type: "boolean" },
        "dry-run": { type: "boolean" },
        name: { type: "string" },
        wait: { type: "string" }
      }
    },
    USAGE
  )
  if (values.help === true) {
    return { help: true }
  }
  const { name } = values
  if (name !== undefined && !NAME.test(name)) {
    throw usageError(`--name takes 1-32 of a-z, 0-9, - and _, not ${JSON.stringify(name)}`, USAGE)
  }
  const tickets = readTickets(positionals)
  if ("problem" in tickets) {
    throw usageError(tickets.problem, USAGE)
  }
  const wait = wholeNumber("--wait", values.wait, DEFAULT_WAIT, 0)
  if (typeof wait === "object") {
    throw usageError(wait.error, USAGE)
  }
  return { help: false, ...tickets, name, dryRun: values["dry-run"] === true, wait, json: values.json === true }
}

/** `words` without the flag that skips permissions and without a worktree flag, its name with it when it has one. */
function leadCommand(words: string[]): string[] {
  const kept: string[] = []
  for (let index = 0; index < words.length; index += 1) {
    const word = words[index] ?? ""
    if (word === UNSAFE || word.startsWith("--worktree=")) {
      continue
    }
    if (WORKTREE.has(word)) {
      const next = words[index + 1]
      if (next !== undefined && !next.startsWith("-")) {
        index += 1
      }
      continue
    }
    kept.push(word)
  }
  return kept
}

/** The Lead's command: worker.command of the config without what is unsafe or isolated; empty when it holds none. */
function commandOf(checkout: string): string[] {
  return leadCommand(resolveConfig(checkout).config.worker.command.split(/\s+/).filter(Boolean))
}

const NO_COMMAND = new CannotRun(
  "worker.command holds no command",
  "set it in .ai/agentic.config.local.json, or remove the key"
)

/** Why a Lead cannot start from `checkout`, by the refusals `lead start` makes, or undefined when it can. */
function whyNot(checkout: string): string | undefined {
  try {
    startingCaller("lead start", "Lead", checkout)
    if (commandOf(checkout).length === 0) {
      throw NO_COMMAND
    }
    return undefined
  } catch (error) {
    if (error instanceof CannotRun) {
      return error.message
    }
    throw error
  }
}

/** The next step when no Lead can start: the Worker's start line, through `worker line`, for the dev to run. */
function lineStep(first: First | undefined): NextStep {
  if (first?.kind === "brief") {
    return { by: "agent", run: shellLine(["dw-sdlc", "worker", "line", "--brief", first.path, "--json"]) }
  }
  const ticket = first?.kind === "issue" ? ` --ticket #${first.number}` : ""
  return {
    by: "agent",
    do: `write the Brief to a file, then run dw-sdlc worker line --brief <file>${ticket} --json and give the dev its line`
  }
}

/** The Lead's name and its first message. */
type Named = { name: string; prompt: string }

const promptOf = (words: string[]): string => `/sdlc-delegate ${words.join(" ")}`

/** The Lead's name and first message from the first ticket, read with gh or from the spec; undefined with no ticket. */
function namedOf({ first, name: given, words }: Cli): Named | undefined {
  if (first === undefined) {
    return undefined
  }
  const name = given ?? leadName(first)
  if (!NAME.test(name)) {
    throw new CannotRun(`${JSON.stringify(name)} is no Lead name`, "name the Lead with --name")
  }
  return { name, prompt: promptOf(words) }
}

/**
 * The dry run's name: an issue whose title gh cannot read gives no name and its problem, so that canStart is
 * still answered; a spec or a name that is bad is a bad argument.
 */
function dryNamed(cli: Cli): { named: Named | undefined; nameProblem?: string } {
  try {
    return { named: namedOf(cli) }
  } catch (error) {
    if (error instanceof CannotRun && cli.first?.kind === "issue" && cli.name === undefined) {
      return { named: undefined, nameProblem: error.message }
    }
    throw error
  }
}

/** The dry run: starts nothing, answers whether a Lead can start, its name and the config a Brief rests on. */
function dryRun(cli: Cli, checkout: string): number {
  const { named, nameProblem } = dryNamed(cli)
  const reason = whyNot(checkout)
  const startLine = ["dw-sdlc", "lead", "start", ...cli.words, ...(cli.name === undefined ? [] : ["--name", cli.name])]
  const startStep: NextStep[] =
    cli.first === undefined ? [] : [{ by: "agent", run: shellLine([...startLine, "--json"]) }]
  const next: NextStep[] = reason === undefined ? startStep : [lineStep(cli.first)]
  if (cli.json) {
    const details = {
      canStart: reason === undefined,
      ...(reason === undefined ? {} : { reason }),
      ...named,
      ...(nameProblem === undefined ? {} : { prompt: promptOf(cli.words), nameProblem }),
      ...sessionConfig(checkout)
    }
    process.stdout.write(`${JSON.stringify({ details, next }, null, 2)}\n`)
  } else {
    const who = named?.name ?? "a Lead"
    const can = `can start ${who}${named === undefined ? "" : `: ${named.prompt}`}`
    process.stdout.write(`${reason === undefined ? can : `cannot start ${who}: ${reason}`}${stepsEnding(next)}\n`)
  }
  return 0
}

async function start(cli: Cli, checkout: string, { name, prompt }: Named): Promise<number> {
  const { space } = startingCaller("lead start", "Lead", checkout)
  const command = commandOf(checkout)
  if (command.length === 0) {
    throw NO_COMMAND
  }

  const { address, tab, reason } = await launch("lead start", {
    name,
    role: "lead",
    space,
    cwd: checkout,
    argv: [...command, prompt],
    wait: cli.wait
  })

  if (cli.json) {
    const started = { name, address, prompt, command: command.join(" "), cwd: checkout }
    const next: NextStep[] = reason === undefined ? [] : [{ by: "agent", run: `hc read ${address} --lines 60` }]
    const delivery = { delivered: reason === undefined, ...(reason === undefined ? {} : { reason }), tab }
    process.stdout.write(`${JSON.stringify({ ...started, ...delivery, next }, null, 2)}\n`)
  }
  if (reason !== undefined) {
    process.stderr.write(undelivered("lead start", name, address, reason, "first message"))
    return 1
  }
  if (!cli.json) {
    process.stdout.write(`started ${name} (${address}) in ${checkout}\n`)
  }
  return 0
}

export async function run(argv: string[]): Promise<number> {
  const cli = parseCli(argv)
  if (cli.help) {
    process.stdout.write(`${USAGE}\n`)
    return 0
  }
  const checkout = repositoryRoot(process.cwd())
  if (cli.dryRun) {
    return dryRun(cli, checkout)
  }
  const named = namedOf(cli)
  if (named === undefined) {
    throw usageError("give the tickets the Lead takes, such as '#525' or a path", USAGE)
  }
  return start(cli, checkout, named)
}
