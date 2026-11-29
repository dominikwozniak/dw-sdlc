// The steps a Lead takes for one Worker of its Delegation, from what herdr reports of it and the verdict its last
// report set: a dialog or a failure goes to the dev, a Recap is read, a wait costs nothing.

import { type NextStep } from "../next-step.ts"
import { hasEnded } from "./herdr.ts"

/** A Worker of the Lead as the plan reads it. */
export type WorkerFact = {
  address: string
  name: string
  /** Whether herdr still runs its terminal. */
  live: boolean
  /** What it reports: idle, working, done, blocked, error, or finished once its terminal ended. */
  status: string
  /** The ticket it carries: its label `dw-sdlc.ticket`. */
  ticket: string | undefined
  /** Its label `dw-sdlc.verdict`. */
  verdict: string | undefined
}

/** The statuses of a Worker whose turn ended: herdr turns a `done` into `idle` once the dev has seen it. */
const TURN_ENDED: ReadonlySet<string> = new Set(["done", "idle"])

/** The steps for `worker`, in order; none while it works or waits. */
export function workerSteps(worker: WorkerFact): NextStep[] {
  const { address, name, status } = worker
  const read: NextStep = { by: "agent", run: `hc read ${address} --lines 40` }
  const tell = (words: string): NextStep => ({ by: "agent", do: `${name} (${address}): ${words}` })
  if (status === "blocked") {
    return [read, tell("tell the dev what it asks; never answer the dialog")]
  }
  // A terminal that finished before a report of done or park cannot wake itself, not even after a wait line.
  if (status === "error" || (!worker.live && !hasEnded(worker.verdict))) {
    return [read, tell("tell the dev")]
  }
  if (!worker.live || !TURN_ENDED.has(status)) {
    return []
  }
  if (worker.verdict === undefined) {
    return [tell("read its screen; a grilling round waits on the dev in its terminal, relay none")]
  }
  // A wait line: the Worker runs the wait itself and wakes itself.
  return worker.verdict === "wait" ? [] : [tell("read the Recap it sent")]
}
