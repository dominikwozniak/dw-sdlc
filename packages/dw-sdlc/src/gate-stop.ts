// What a Gate that cannot run adds to its `--json` document, so exit 2 reads as it does for every
// command that takes `--json`: { error, remedy, performed }.

import { stopDocument } from "./cannot-run.ts"

type Ran = { status: string; exitCode: number | null; command: string | null }

/** The parts of a Gate report the exit 2 keys read. */
export type StoppedReport = {
  status: string
  failures: { message: string; remedy: string }[]
  steps: (Ran & { command: string })[]
  checks: (Ran & { name: string })[]
}

/**
 * The first failure's problem and remedy, and each Step or script Check that ran, so a retry knows what it
 * repeats. Nothing on a Gate that could run.
 */
export function stopKeys(report: StoppedReport): Record<string, unknown> {
  const [first] = report.failures
  if (report.status !== "error" || first === undefined) {
    return {}
  }
  const ran = [
    ...report.steps.map(({ command, status, exitCode }) => ({ kind: "step", command, status, exitCode })),
    ...report.checks.flatMap(({ name, command, status, exitCode }) =>
      command === null ? [] : [{ kind: "check", name, command, status, exitCode }]
    )
  ].filter((one) => one.status !== "skipped")
  return stopDocument(first.message, first.remedy, ran)
}
