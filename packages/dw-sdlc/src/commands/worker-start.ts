// `dw-sdlc worker start`: puts a Brief in a herdr terminal as a Worker's first message, on the command the
// config names and the model and effort its Brief names, marks the ticket the Worker carries, and reads back
// whether the Worker took it.

import { repositoryRoot, resolveConfig } from "../agentic-config.ts"
import { badEffort, badModel, modelOf, readBrief } from "../brief-model.ts"
import { CannotRun, readArgs, usageError } from "../cannot-run.ts"
import type { NextStep } from "../next-step.ts"
import {
  DEFAULT_MAX_WORKERS,
  hasEnded,
  isLive,
  readTerminal,
  TICKET_LABEL,
  wholeNumber,
  type Worker,
  workersOf
} from "../worker/herdr.ts"
import { launch, type Launch, type Launched, NAME, startingCaller, TAB_WAIT, undelivered } from "../worker/launch.ts"
import { freshenOrigin } from "../worker/origin.ts"
import { type Performed, prepareWorktree } from "../worker/worktree.ts"

export const summary = "start a Worker on a Brief in a herdr terminal"

const USAGE = `Usage: dw-sdlc worker start --brief <file> --name <name> [--ticket <source>] [--model <model>]
                            [--effort <effort>] [--max-workers <n>] [--wait <seconds>] [--json]

Starts a Worker in the background and gives it the Brief as its first message. It runs hc run with the name,
the label role=worker, --outlive-parent and the repository as the folder, then worker.command of the config
with --worktree <name>, --model, --effort and the Brief. worker.command is split on whitespace, so it holds
no quoted word. When the Lead sits in a herdr space the Worker joins it, and its tab, which herdr numbers,
takes the Worker's name: the window lists the tab a moment after hc run, so the command looks for it for up
to ${TAB_WAIT} seconds, or --wait when shorter, while it reads the terminal back.

--ticket <source> marks the ticket the Worker carries, an issue such as #12 or the path of a spec or Brief
file, as the label dw-sdlc.ticket=<source> on the Worker's terminal, set as it starts, so a Lead finds which
Worker carries which ticket.

The model and the effort come from the last line of the Brief that reads Model and effort: \`<model>\`,
\`<effort>\`: <reason>. --model and --effort override it, each its own value. A Brief with no such line takes
worker.model and worker.effort of the config. A line whose model is no model name (empty, a flag, or a
<placeholder>) or whose effort is no effort is exit 2, unless a flag overrides that value: a Worker must not
run on what its Brief does not say.

It reads the terminal back for up to --wait seconds (default 30), until the Worker shows work: its status
turns working, blocked or done. For a Brief that opens with a slash command, working counts once two reads a
second apart say it. It fails when herdr reports the first message as unsent, the terminal has
ended, the Worker reports an error, Claude Code refuses the slash command the Brief opens with as an unknown
command, or the Worker is still idle or silent when the time is up. It never sends the Brief again: read the
terminal with hc read first.

Before it starts the Worker it fetches origin's default branch into the clone (the branch origin/HEAD names,
else baseBranch of the config, else every branch of origin), so the Worker's worktree, branched from
origin/<default>, begins from origin's tip. A clone with no origin skips the fetch. When the
fetch fails the command starts no Worker and exits 2.

When the config names worktree.setup, it then makes that worktree itself, .claude/worktrees/<name> on the
branch worktree-<name>, copies in what .worktreeinclude names, and runs each command there, as long as it
takes, so the skills and tools an install brings exist at the first message. A command that fails starts no
Worker and exits 2 with its last lines; the worktree stays, and the next start of that name moves it forward
to origin's tip, or warns that work of its own keeps it back, and runs the setup in it again. A worktree a
live session holds, and a branch of that name with no worktree, are exit 2 too, for they may hold work. With
no worktree.setup Claude Code makes the worktree.

It refuses outside herdr ($HC_TERMINAL_ID unset), in a Worker (the caller's terminal carries the label
role=worker), in a linked worktree, and when the Lead already has three Workers in flight. A Worker is in
flight while its terminal is live and its label dw-sdlc.verdict, which worker report sets, reads neither
done nor park; one that reported its end and waits for the Sweep is not counted, and one a message resumed
since, which clears that label (dw-sdlc worker resume), is counted again. --max-workers <n> raises
the three, only on the dev's word. Each refusal is exit 2 with a remedy. The name is 1-32 of a-z, 0-9, - and
_; it names the worktree too.

One line, or one JSON document with --json.

Exit 0 started and delivered. Exit 1 started but not delivered: its next is { by: "agent", run: "hc read
<address> --lines 60" }, then { by: "agent", do: "tell the dev; never send the Brief again or start the
Worker twice" }; the plain line ends in those steps and --json carries them as next. Exit 2 when it cannot
run, a failed fetch or setup included. Under --json exit 2 prints { error, remedy, performed } on stdout;
performed lists the worktree made and each setup command run, a failed one with its output, and an hc run that
answered no address: a terminal may stand, so check hc ls before a retry. It is empty when none of them ran.`

const DEFAULT_WAIT = 30

type Cli = {
  help: false
  brief: string
  name: string
  ticket: string | undefined
  model: string | undefined
  effort: string | undefined
  max: number
  wait: number
  json: boolean
}

function parseCli(argv: string[]): Cli | { help: true } {
  const { values } = readArgs(
    {
      args: argv,
      options: {
        help: { type: "boolean", short: "h" },
        json: { type: "boolean" },
        brief: { type: "string" },
        name: { type: "string" },
        ticket: { type: "string" },
        model: { type: "string" },
        effort: { type: "string" },
        "max-workers": { type: "string" },
        wait: { type: "string" }
      }
    },
    USAGE
  )
  if (values.help === true) {
    return { help: true }
  }
  const { brief, name, ticket, model, effort } = values
  if (brief === undefined) {
    throw usageError("name the Brief file: --brief <file>", USAGE)
  }
  if (name === undefined || !NAME.test(name)) {
    throw usageError(`--name takes 1-32 of a-z, 0-9, - and _, not ${JSON.stringify(name ?? "")}`, USAGE)
  }
  if (ticket !== undefined && ticket.trim() === "") {
    throw usageError("--ticket takes an issue such as #12, or the path of a spec or Brief file", USAGE)
  }
  const modelProblem = model === undefined ? undefined : badModel(model)
  if (modelProblem !== undefined) {
    throw usageError(`--model ${modelProblem}`, USAGE)
  }
  const effortProblem = effort === undefined ? undefined : badEffort(effort)
  if (effortProblem !== undefined) {
    throw usageError(`--effort ${effortProblem}`, USAGE)
  }
  const max = wholeNumber("--max-workers", values["max-workers"], DEFAULT_MAX_WORKERS, 1)
  const wait = wholeNumber("--wait", values.wait, DEFAULT_WAIT, 0)
  if (typeof max === "object") {
    throw usageError(max.error, USAGE)
  }
  if (typeof wait === "object") {
    throw usageError(wait.error, USAGE)
  }
  return { help: false, brief, name, ticket, model, effort, max, wait, json: values.json === true }
}

/**
 * How many of the Lead's live Workers are in flight: those whose `dw-sdlc.verdict` label reads neither done
 * nor park. A Worker herdr no longer has is not counted. An `hc get` that fails stops the start, since a
 * Worker it cannot read must not count as ended.
 */
function inFlight(live: Worker[]): number {
  return live.filter((worker) => {
    const reading = readTerminal(worker.address)
    return !("gone" in reading) && !hasEnded(reading.verdict)
  }).length
}

/** What a start that sent the Brief but saw no work tells the agent next. */
function unconfirmed(address: string): NextStep[] {
  return [
    { by: "agent", run: `hc read ${address} --lines 60` },
    { by: "agent", do: "tell the dev; never send the Brief again or start the Worker twice" }
  ]
}

/** `launch`, a stop of which lists `prepared`, what the start ran before it, ahead of its own. */
async function launchAfter(prepared: Performed[], what: Launch): Promise<Launched> {
  try {
    return await launch("worker start", what)
  } catch (error) {
    if (error instanceof CannotRun) {
      const performed = [...prepared, ...(error.detail.performed ?? [])]
      throw new CannotRun(error.message, error.remedy, { ...error.detail, performed })
    }
    throw error
  }
}

async function start(cli: Cli): Promise<number> {
  const brief = readBrief(cli.brief)
  const checkout = repositoryRoot(process.cwd())
  const { id: leadId, space } = startingCaller("worker start", "Worker", checkout)
  const { baseBranch, worker, worktree } = resolveConfig(checkout).config
  const command = worker.command.split(/\s+/).filter(Boolean)
  if (command.length === 0) {
    throw new CannotRun("worker.command holds no command", "set it in .ai/agentic.config.local.json, or remove the key")
  }
  const fromBrief = modelOf(brief, cli.brief, cli)
  const model = cli.model ?? fromBrief.model ?? worker.model
  const effort = cli.effort ?? fromBrief.effort ?? worker.effort

  // Terminals still live are no more than the Workers in flight, so the limit under them needs no read.
  const live = workersOf(leadId, false).filter(isLive)
  const flying = live.length < cli.max ? live.length : inFlight(live)
  if (flying >= cli.max) {
    throw new CannotRun(
      `${leadId} already has ${flying} Workers in flight (the limit is ${cli.max})`,
      `carry one through first, or raise the limit with --max-workers ${flying + 1}`
    )
  }

  // Before hc run, so a failed fetch or setup starts no terminal.
  freshenOrigin(checkout, baseBranch)
  const { setup } = worktree
  const prepared = setup.length === 0 ? [] : await prepareWorktree(checkout, cli.name, setup, baseBranch)

  const { address, tab, reason } = await launchAfter(prepared, {
    name: cli.name,
    role: "worker",
    space,
    labels: cli.ticket === undefined ? {} : { [TICKET_LABEL]: cli.ticket },
    cwd: checkout,
    argv: [...command, "--worktree", cli.name, "--model", model, "--effort", effort, brief],
    wait: cli.wait
  })

  const next = reason === undefined ? undefined : unconfirmed(address)
  if (cli.json) {
    const started = { name: cli.name, address, command: worker.command, model, effort, cwd: checkout }
    const ticket = cli.ticket === undefined ? {} : { ticket: cli.ticket }
    const document = {
      ...started,
      ...ticket,
      delivered: reason === undefined,
      ...(reason === undefined ? {} : { reason }),
      tab,
      ...(next === undefined ? {} : { next })
    }
    process.stdout.write(`${JSON.stringify(document, null, 2)}\n`)
  }
  if (reason !== undefined && next !== undefined) {
    process.stderr.write(undelivered("worker start", cli.name, address, reason, "Brief", next))
    return 1
  }
  if (!cli.json) {
    process.stdout.write(`started ${cli.name} (${address}) on ${model} at ${effort} effort\n`)
  }
  return 0
}

export async function run(argv: string[]): Promise<number> {
  const cli = parseCli(argv)
  if (cli.help) {
    process.stdout.write(`${USAGE}\n`)
    return 0
  }
  return start(cli)
}
