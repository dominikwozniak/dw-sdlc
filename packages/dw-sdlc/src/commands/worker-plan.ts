// `dw-sdlc worker plan`: reads a Lead's Delegation from GitHub and herdr on every call and answers what the Lead
// does next, so the Lead keeps no queue in its context.

import { existsSync } from "node:fs"
import { tmpdir } from "node:os"

import { repositoryRoot } from "../agentic-config.ts"
import { CannotRun, readArgs, usageError } from "../cannot-run.ts"
import { stepsEnding } from "../next-step.ts"
import { sessionConfig } from "../session-config.ts"
import { type Item, labelOf, merge, parseArgument, parseLabel, wordOf } from "../worker/delegation-items.ts"
import {
  DEFAULT_MAX_WORKERS,
  labelTerminal,
  MAX_WORKERS_LABEL,
  readTerminal,
  table,
  TICKET_LABEL,
  TICKETS_LABEL,
  wholeNumber,
  workersOf
} from "../worker/herdr.ts"
import { startingCaller } from "../worker/launch.ts"
import { type Plan, plan, type Status } from "../worker/plan.ts"
import { readTickets } from "../worker/tickets.ts"
import { type WorkerFact } from "../worker/worker-steps.ts"

export const summary = "read the Delegation from GitHub and herdr and answer what the Lead does next"

const USAGE = `Usage: dw-sdlc worker plan [<ticket>...] [<model>/<effort>] [--max-workers <n>] [--json]

Reads the Lead's Delegation, the tickets it hands to Workers, from GitHub and herdr on every call, and answers
the tickets' states, the starts and who holds the next move. The Lead calls it at the start and on every wake
and keeps no queue in its context: the same call on an unchanged Delegation gives the same answer.

A ticket is an issue (#12 or 12), or the path of a spec file or a Brief file, which is one ticket and is read
with no gh call; a path ending in .md is a ticket before its file exists. A key of another tracker, such as
VER-2681, is refused: hand it as the path of a spec or Brief file that names it. After a ticket the dev's word sets its model and effort: #13:opus/medium, #13:opus,
#13:/medium. A word with no ticket (opus/medium, opus, /medium, or an effort alone such as high) applies to
every ticket; the word after a ticket wins over it, half by half. A model or an effort the word leaves out is
null in the answer: the Lead routes it by templates/brief.md#model-and-effort.

State is on the labels of the Lead's terminal. The first call with tickets sets dw-sdlc.tickets, the tickets
and their words comma apart, such as #12,#13:opus/medium,/tmp/x/brief.md; a bare call reads it back, and a
call with #30 adds that ticket to the others. --max-workers <n> sets dw-sdlc.max-workers, the most Workers in
flight (3 until the dev says more); a bare call reads it, and each start step then carries --max-workers <n>.
A call that changes nothing sets no label. The Workers it counts are this Lead's: it matches a Worker to its
ticket by the label dw-sdlc.ticket that worker start --ticket sets, and a Worker is in flight while its
terminal is live and its label dw-sdlc.verdict reads neither done nor park.

Each issue is read with gh issue view <n> --json number,title,state,labels,subIssues,blockedBy. An issue with
open sub-issues turns into its sub-issues, read the same way, which take its word. A ticket is skipped, with a
reason, when it is closed, labelled ready-for-human or needs-info, or blocked by an open issue outside the
set. blockedBy within the set orders the tickets, and a ticket behind an open blocker of the set waits. Each
ticket is started, ready, queued behind #<n>, or skipped.

Each Worker is named worker-<n>-<slug>, the slug the first words of the title, as worker line names it, or
worker-<slug> from a Brief file's name; its Brief is <the temporary folder>/<name>.md.

--json answers { status, tickets, details, next }. tickets holds for each: source, title, name, brief, model,
effort, state, reason for a skipped one, address for a started one. details holds worker.model, worker.effort
and gate.command of the config, maxWorkers and inFlight. next, in order, with the agent's and the dev's steps:
 - with no Worker of this Lead started yet, one start: route by templates/brief.md#model-and-effort when a
   Brief is to be written for a ticket with no word, write the Brief for <source> to <path> unless it exists,
   dw-sdlc worker start --brief <path> --name <name> --ticket <source> --json, then dw-sdlc worker plan --json;
 - afterwards every ready start within the limit, the write step only for a Brief that does not exist yet;
 - at wait, park and done, never at act, the steps for each Worker of this Lead, in the order hc ls lists
   them, each do step opening with <name> (<address>):
   blocked: hc read <address> --lines 40, then tell the dev what it asks; never answer the dialog;
   error, or finished before a verdict of done or park: hc read <address> --lines 40, then tell the dev;
   live, its turn ended (done or idle), with a verdict other than wait: read the Recap it sent, on every
   call while its terminal lives;
   its turn ended with the verdict wait: no step, as the Worker runs its wait and wakes itself;
   its turn ended with no report: read its screen; a grilling round waits on the dev in its terminal,
   relay none;
 - at done, after those, give the combined Recap from dw-sdlc recap --json, then the dev's /sdlc-sweep.
The plain answer lists the tickets and ends with the status and the steps of next, each marked agent or dev.

status is act when next holds a start; wait when Workers are in flight and nothing starts; park when nothing
is in flight and the queue waits on open tickets whose Workers parked or on issues outside the set, or when no
ticket started; done when every ticket that started ended and the queue is empty.

It refuses outside herdr ($HC_TERMINAL_ID unset), in a Worker (the caller's terminal carries the label
role=worker) and in a linked worktree. worker ls stays a plain list of the Workers for the dev.

Exit 0 done, 10 act, 20 wait, 30 park, 2 when it cannot run. Under --json exit 2 prints
{ error, remedy, performed } on stdout; performed is empty, as the call started nothing.`

const EXIT: Record<Status, number> = { done: 0, act: 10, wait: 20, park: 30 }

type Cli = { help: false; items: Item[]; max: number | undefined; json: boolean }

function parseCli(argv: string[]): Cli | { help: true } {
  const { values, positionals } = readArgs(
    {
      args: argv,
      allowPositionals: true,
      options: {
        help: { type: "boolean", short: "h" },
        json: { type: "boolean" },
        "max-workers": { type: "string" }
      }
    },
    USAGE
  )
  if (values.help === true) {
    return { help: true }
  }
  const max =
    values["max-workers"] === undefined ? undefined : wholeNumber("--max-workers", values["max-workers"], 0, 1)
  if (typeof max === "object") {
    throw usageError(max.error, USAGE)
  }
  const items = positionals
    .flatMap((word) => word.split(/\s+/))
    .filter((word) => word !== "")
    .map((word) => {
      const item = parseArgument(word)
      if ("problem" in item) {
        throw usageError(item.problem, USAGE)
      }
      return item
    })
  return { help: false, items, max, json: values.json === true }
}

/** The limit the label of the Lead's terminal holds, if it holds one. */
function heldLimit(label: string | undefined): number | undefined {
  if (label === undefined) {
    return undefined
  }
  const limit = wholeNumber(MAX_WORKERS_LABEL, label, 0, 1)
  if (typeof limit === "object") {
    throw new CannotRun(
      `the label ${MAX_WORKERS_LABEL} holds ${JSON.stringify(label)}`,
      "set it with worker plan --max-workers <n>"
    )
  }
  return limit
}

/** Each Worker of `leadId`, the finished ones too, with the ticket and the verdict its terminal carries. */
function workerFacts(leadId: string): WorkerFact[] {
  return workersOf(leadId, true).flatMap((worker) => {
    const reading = readTerminal(worker.address)
    return "gone" in reading
      ? []
      : [
          {
            address: worker.address,
            name: worker.name,
            live: worker.state === "live",
            status: worker.status,
            ticket: reading.labels[TICKET_LABEL],
            verdict: reading.verdict
          }
        ]
  })
}

/** Sets `label` on the Lead's terminal to `value` unless it holds it already. */
function keep(leadId: string, held: Record<string, string>, label: string, value: string): void {
  if (held[label] === value) {
    return
  }
  const refused = labelTerminal(leadId, { [label]: value })
  if (refused !== undefined) {
    throw new CannotRun(refused, "check hc label --help, then call again")
  }
}

function plainAnswer({ status, tickets, inFlight, next }: Plan, limit: number): string {
  const rows = tickets.map((ticket) => [
    ticket.source,
    ticket.name,
    ticket.reason === undefined ? ticket.state : `${ticket.state}: ${ticket.reason}`,
    `${ticket.model ?? "-"}/${ticket.effort ?? "-"}`
  ])
  const list = table([["TICKET", "NAME", "STATE", "MODEL/EFFORT"], ...rows])
  return `${list}\n${status}: ${inFlight} of ${limit} Workers in flight${stepsEnding(next)}\n`
}

export function run(argv: string[]): number {
  const cli = parseCli(argv)
  if (cli.help) {
    process.stdout.write(`${USAGE}\n`)
    return 0
  }
  const root = repositoryRoot(process.cwd())
  const caller = startingCaller("worker plan", "Worker", root)
  const items = merge(parseLabel(caller.labels[TICKETS_LABEL] ?? ""), cli.items)
  if (!items.some((item) => item.kind !== "word")) {
    throw new CannotRun(
      "no tickets: the Lead's terminal holds none and the call names none",
      "start with dw-sdlc worker plan <tickets>"
    )
  }
  const held = heldLimit(caller.labels[MAX_WORKERS_LABEL])
  const limit = cli.max ?? held ?? DEFAULT_MAX_WORKERS

  const tickets = readTickets(items)
  const workers = workerFacts(caller.id)
  keep(caller.id, caller.labels, TICKETS_LABEL, labelOf(items))
  if (cli.max !== undefined) {
    keep(caller.id, caller.labels, MAX_WORKERS_LABEL, String(cli.max))
  }

  const { worker, gate } = sessionConfig(root)
  const answer = plan({
    tickets,
    word: wordOf(items),
    workers,
    limit,
    limitSet: cli.max !== undefined || held !== undefined,
    briefDir: tmpdir(),
    exists: existsSync
  })
  if (cli.json) {
    const details = {
      worker: { model: worker.model, effort: worker.effort },
      gate,
      maxWorkers: limit,
      inFlight: answer.inFlight
    }
    const { status, tickets: rows, next } = answer
    process.stdout.write(`${JSON.stringify({ status, tickets: rows, details, next }, null, 2)}\n`)
  } else {
    process.stdout.write(plainAnswer(answer, limit))
  }
  return EXIT[answer.status]
}
