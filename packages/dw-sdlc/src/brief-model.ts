// The model and effort a Brief names on its `Model and effort:` line, as `worker start` and `worker line`
// read them.

import { readFileSync } from "node:fs"
import { resolve } from "node:path"

import { WORKER_EFFORTS } from "./agentic-config.ts"
import { CannotRun, messageOf } from "./cannot-run.ts"

/** The Brief's last `Model and effort: `<model>`, `<effort>`: <reason>` line. */
const MODEL_LINE = /^Model and effort:\s*`([^`\n]*)`\s*,\s*`([^`\n]*)`/gm

/** The Brief's text; a file that is missing or holds only whitespace stops the command. */
export function readBrief(file: string): string {
  let text: string
  try {
    text = readFileSync(resolve(file), "utf8")
  } catch (error) {
    throw new CannotRun(`cannot read the Brief ${file}: ${messageOf(error)}`)
  }
  if (text.trim() === "") {
    throw new CannotRun(`the Brief ${file} is empty`)
  }
  return text
}

/** Why `model` is no model name, else undefined. */
export function badModel(model: string): string | undefined {
  return model.trim() === "" || model.startsWith("-") || /[<>]/.test(model)
    ? `takes a model name, not ${JSON.stringify(model)}`
    : undefined
}

/** Why `effort` is no effort, else undefined. */
export function badEffort(effort: string): string | undefined {
  return (WORKER_EFFORTS as readonly string[]).includes(effort)
    ? undefined
    : `takes one of ${WORKER_EFFORTS.join(", ")}, not ${JSON.stringify(effort)}`
}

/**
 * The model and effort of the Brief's `Model and effort:` line, none for a Brief without the line. A value
 * that is no model or no effort stops the command, unless its flag overrides it.
 */
export function modelOf(
  brief: string,
  file: string,
  flags: { model: string | undefined; effort: string | undefined }
): { model?: string; effort?: string } {
  const line = [...brief.matchAll(MODEL_LINE)].at(-1)
  if (line === undefined) {
    return {}
  }
  const [, model = "", effort = ""] = line
  const problems = [
    flags.model === undefined ? { which: "model", problem: badModel(model) } : undefined,
    flags.effort === undefined ? { which: "effort", problem: badEffort(effort) } : undefined
  ]
  const bad = problems.find((found) => found?.problem !== undefined)
  if (bad !== undefined) {
    throw new CannotRun(
      `the Model and effort line of the Brief ${file} is bad: ${bad.which} ${bad.problem}`,
      "fix the line in the Brief, or name the model and the effort with --model and --effort"
    )
  }
  return { model, effort }
}
