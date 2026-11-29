// The title of an issue, read with gh: what `worker line` and `lead start` name a session from.

import { CannotRun } from "./cannot-run.ts"
import { gh, said } from "./pr/read.ts"

/** The title of issue `number`, read with gh; `remedy` says what to do when gh cannot give it. */
export function issueTitle(number: number, remedy: string): string {
  const read = gh(["issue", "view", String(number), "--json", "title"])
  if (read.status !== 0) {
    throw new CannotRun(`gh cannot read issue #${number}: ${said(read.stderr)}`, `check the number, or ${remedy}`)
  }
  let title: unknown
  try {
    const reply: unknown = JSON.parse(read.stdout)
    title = typeof reply === "object" && reply !== null && "title" in reply ? reply.title : undefined
  } catch {
    title = undefined
  }
  if (typeof title !== "string") {
    throw new CannotRun(`gh answered no title for issue #${number}`, remedy)
  }
  return title
}
