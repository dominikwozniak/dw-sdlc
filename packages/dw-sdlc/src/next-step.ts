// The Next step of a command's answer and how a plain answer ends with them, for every command that
// answers `next`.

/**
 * One step of an answer's `next`, the agent's or the dev's. `run` is an exact command: for the agent a
 * shell command, for the dev what they type, shell or a slash command. `do` is one line of judgement,
 * carried out on the answer's `details`.
 */
export type NextStep = { by: "agent" | "dev"; run: string } | { by: "agent" | "dev"; do: string }

/** The end of a plain answer: each step of `next` in order, marked agent or dev; empty for none. */
export function stepsEnding(next: NextStep[]): string {
  return next.map((step) => ` — ${step.by}: ${"run" in step ? step.run : step.do}`).join("")
}
