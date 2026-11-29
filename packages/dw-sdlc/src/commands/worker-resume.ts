// `dw-sdlc worker resume`: a message that resumes a Worker which reported its end clears that verdict, so the
// Worker counts in flight again until its next report. The sdlc plugin's UserPromptSubmit hook runs it.

import { readArgs } from "../cannot-run.ts"
import { hasEnded, labelTerminal, lead, readTerminal, VERDICT_LABEL } from "../worker/herdr.ts"

export const summary = "clear this Worker's done or park verdict as a message resumes it"

const USAGE = `Usage: dw-sdlc worker resume

Run by the sdlc plugin's UserPromptSubmit hook each time a session in a herdr terminal receives a message:
one the dev types, or one a Lead relays. When this terminal carries the label role=worker and its label
${VERDICT_LABEL} reads done or park, it removes that label (hc label <terminal> ${VERDICT_LABEL}=) and says
so in one line, which the hook hands to the session. The Worker is in flight again: the Sweep keeps it and
its worktree, and worker start counts it. Its next dw-sdlc worker report sets the label again from the
Recap's first word.

A Worker with no verdict, or one of act or wait, and every terminal that does not carry role=worker, are
left as they are, and it prints nothing.

Needs a terminal herdr started ($HC_TERMINAL_ID) and hc on PATH.

Exit 0 cleared or nothing to clear, 1 when hc label refuses and the label stays, 2 when it cannot run.`

export function run(argv: string[]): number {
  const { values } = readArgs({ args: argv, options: { help: { type: "boolean", short: "h" } } }, USAGE)
  if (values.help === true) {
    process.stdout.write(`${USAGE}\n`)
    return 0
  }
  const own = lead()
  const reading = readTerminal(own)
  if ("gone" in reading || reading.role !== "worker" || !hasEnded(reading.verdict)) {
    return 0
  }
  const label = `${VERDICT_LABEL}=${reading.verdict ?? ""}`
  const refused = labelTerminal(own, { [VERDICT_LABEL]: "" })
  if (refused !== undefined) {
    process.stderr.write(
      `dw-sdlc worker resume: ${refused}; ${label} stays, so a Sweep may stop this Worker as ended: ` +
        `remove it with hc label ${own} ${VERDICT_LABEL}=\n`
    )
    return 1
  }
  process.stdout.write(
    `${label} cleared: this Worker is in flight again, and the Sweep keeps it until it reports once more; ` +
      `when this work ends, deliver its Recap with dw-sdlc worker report as the Brief says\n`
  )
  return 0
}
