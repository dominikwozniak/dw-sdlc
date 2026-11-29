// What a Lead does next with its Delegation, decided from the tickets as GitHub holds them and the Workers as
// herdr holds them: each ticket's state, the order, the starts within the limit, and who holds the next move.

import { join } from "node:path"

import { CannotRun } from "../cannot-run.ts"
import { type NextStep } from "../next-step.ts"
import { shellLine } from "../shell-line.ts"
import { briefWorkerName, issueWorkerName } from "../worker-name.ts"
import { type Word } from "./delegation-items.ts"
import { hasEnded } from "./herdr.ts"
import { NAME } from "./launch.ts"
import { type Ticket } from "./tickets.ts"

/** A Worker of the Lead as the plan reads it. */
export type WorkerFact = {
  address: string
  /** Whether herdr still runs its terminal. */
  live: boolean
  /** The ticket it carries: its label `dw-sdlc.ticket`. */
  ticket: string | undefined
  /** Its label `dw-sdlc.verdict`. */
  verdict: string | undefined
}

export type Status = "act" | "wait" | "park" | "done"

/** One ticket of the plan. `model` and `effort` are null where the dev's word sets none. */
export type PlanTicket = {
  source: string
  title: string
  name: string
  brief: string
  model: string | null
  effort: string | null
  /** `started`, `ready`, `queued behind #<n>` or `skipped`. */
  state: string
  reason?: string
  /** The terminal of the Worker that carries it. */
  address?: string
}

export type Plan = { status: Status; tickets: PlanTicket[]; inFlight: number; next: NextStep[] }

export type Facts = {
  tickets: Ticket[]
  /** The dev's word with no ticket. */
  word: Word
  workers: WorkerFact[]
  /** The most Workers in flight. */
  limit: number
  /** Whether the dev set the limit, so each start carries it. */
  limitSet: boolean
  /** The folder the Briefs are written to. */
  briefDir: string
  exists: (path: string) => boolean
}

const ROUTE = "route by templates/brief.md#model-and-effort"

function nameOf({ number, title, source }: Ticket): string {
  const name = number === undefined ? briefWorkerName(source) : issueWorkerName(number, title)
  if (!NAME.test(name)) {
    throw new CannotRun(
      `${source} gives the Worker the name ${JSON.stringify(name)}, which hc refuses`,
      "give the file a name with letters or digits in it"
    )
  }
  return name
}

/** Why `ticket` is skipped given the tickets already skipped, else undefined. */
function skipReason(ticket: Ticket, inSet: Set<number>, skipped: Map<number, string>): string | undefined {
  if (ticket.skip !== undefined) {
    return ticket.skip
  }
  const outside = ticket.blockedBy.find((blocker) => blocker.open && !inSet.has(blocker.number))
  if (outside !== undefined) {
    return `blocked by #${outside.number}, open and outside the set`
  }
  const stuck = ticket.blockedBy.find((blocker) => blocker.open && skipped.has(blocker.number))
  return stuck === undefined ? undefined : `blocked by #${stuck.number}, which is skipped`
}

/** The tickets with a blocker before them: the order given, each ticket after the open blockers it has in the set. */
function ordered(tickets: Ticket[]): Ticket[] {
  const inSet = new Set(tickets.flatMap(({ number }) => (number === undefined ? [] : [number])))
  const placed = new Set<number>()
  const rest = [...tickets]
  const result: Ticket[] = []
  while (rest.length > 0) {
    // A cycle leaves no free ticket: the rest keep the order given.
    const at = Math.max(
      0,
      rest.findIndex((ticket) =>
        ticket.blockedBy.every((blocker) => !inSet.has(blocker.number) || placed.has(blocker.number))
      )
    )
    const [next] = rest.splice(at, 1)
    if (next !== undefined) {
      result.push(next)
      if (next.number !== undefined) {
        placed.add(next.number)
      }
    }
  }
  return result
}

export function plan(facts: Facts): Plan {
  const { word, workers, limit, limitSet, briefDir, exists } = facts
  const tickets = ordered(facts.tickets)
  const inSet = new Set(tickets.flatMap(({ number }) => (number === undefined ? [] : [number])))
  const carried = (ticket: Ticket) => workers.find((worker) => worker.ticket === ticket.source)

  // A ticket is skipped by its own read, by an open blocker outside the set, or by one skipped before it.
  const skipped = new Map<number, string>()
  const reasons = new Map<string, string>()
  for (let changed = true; changed;) {
    changed = false
    for (const ticket of tickets) {
      const reason =
        carried(ticket) === undefined && !reasons.has(ticket.source) ? skipReason(ticket, inSet, skipped) : undefined
      if (reason !== undefined) {
        reasons.set(ticket.source, reason)
        if (ticket.number !== undefined) {
          skipped.set(ticket.number, reason)
        }
        changed = true
      }
    }
  }

  const rows: PlanTicket[] = tickets.map((ticket) => {
    const name = nameOf(ticket)
    const model = ticket.word.model ?? word.model ?? null
    const effort = ticket.word.effort ?? word.effort ?? null
    const base = {
      source: ticket.source,
      title: ticket.title,
      name,
      brief: join(briefDir, `${name}.md`),
      model,
      effort
    }
    const worker = carried(ticket)
    if (worker !== undefined) {
      return { ...base, state: "started", address: worker.address }
    }
    const reason = reasons.get(ticket.source)
    if (reason !== undefined) {
      return { ...base, state: "skipped", reason }
    }
    const behind = ticket.blockedBy.find((blocker) => blocker.open && inSet.has(blocker.number))
    return { ...base, state: behind === undefined ? "ready" : `queued behind #${behind.number}` }
  })

  const inFlight = workers.filter((worker) => worker.live && !hasEnded(worker.verdict)).length
  const ready = rows.filter((row) => row.state === "ready")
  const first = workers.length === 0
  const starts = first ? ready.slice(0, 1) : ready.slice(0, Math.max(0, limit - inFlight))

  const written = starts.filter((row) => !exists(row.brief))
  const next: NextStep[] = []
  if (written.some((row) => row.model === null || row.effort === null)) {
    next.push({ by: "agent", do: ROUTE })
  }
  for (const row of starts) {
    if (!exists(row.brief)) {
      next.push({ by: "agent", do: `write the Brief for ${row.source} to ${row.brief}` })
    }
    const cap = limitSet ? ["--max-workers", String(limit)] : []
    const words = [
      "dw-sdlc",
      "worker",
      "start",
      "--brief",
      row.brief,
      "--name",
      row.name,
      "--ticket",
      row.source,
      ...cap,
      "--json"
    ]
    next.push({ by: "agent", run: shellLine(words) })
  }
  if (first && starts.length > 0) {
    next.push({ by: "agent", run: "dw-sdlc worker plan --json" })
  }

  const queued = rows.some((row) => row.state.startsWith("queued"))
  const began = rows.some((row) => row.state === "started")
  let status: Status
  if (starts.length > 0) {
    status = "act"
  } else if (inFlight > 0) {
    status = "wait"
  } else if (queued || !began) {
    status = "park"
  } else {
    status = "done"
    next.push(
      { by: "agent", do: "give the combined Recap from dw-sdlc recap --json" },
      { by: "dev", run: "/sdlc-sweep" }
    )
  }
  return { status, tickets: rows, inFlight, next }
}
