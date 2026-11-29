// The tickets `lead start` takes as `/sdlc-delegate` does, and the Lead's name from the first of them: an issue
// `lead-<n>-<slug>` from its title, a Brief file its file name with `lead-` in the place of `worker-`, a spec
// `lead-<slug>` from its title.

import { readFileSync } from "node:fs"
import { basename } from "node:path"

import { CannotRun, messageOf } from "./cannot-run.ts"
import { issueTitle } from "./issue-title.ts"
import { briefLeadName, issueLeadName, specLeadName } from "./worker-name.ts"

/** What the first ticket is, which decides the Lead's name. */
export type First = { kind: "issue"; number: number } | { kind: "brief"; path: string } | { kind: "spec"; path: string }

/** The tickets as `/sdlc-delegate` reads them, each word as the dev gave it but an issue written as `#<n>`; no `first` for none. */
export type Tickets = { words: string[]; first: First | undefined }

const ISSUE = /^#?([1-9]\d*)(:\S+)?$/
const REMEDY = "name the Lead with --name"

/** A word that names a file: it has a folder or ends in `.md`. */
function isPath(word: string): boolean {
  return word.includes("/") || /\.md$/i.test(word)
}

/** The tickets of `args`, or why their first is none; no ticket at all is a valid answer, for the caller to judge. */
export function readTickets(args: string[]): Tickets | { problem: string } {
  const [head] = args
  if (head === undefined) {
    return { words: [], first: undefined }
  }
  const words = args.map((word) => {
    const issue = ISSUE.exec(word)
    return issue === null ? word : `#${issue[1]}${issue[2] ?? ""}`
  })
  const number = ISSUE.exec(head)?.[1]
  if (number !== undefined) {
    return { words, first: { kind: "issue", number: Number(number) } }
  }
  if (!isPath(head)) {
    return { problem: `the first ticket is an issue such as '#525' or a path, not ${JSON.stringify(head)}` }
  }
  return { words, first: { kind: /^worker-/i.test(basename(head)) ? "brief" : "spec", path: head } }
}

/** The first heading of the spec at `path`, undefined when it holds none. */
function specTitle(path: string): string | undefined {
  let text: string
  try {
    text = readFileSync(path, "utf8")
  } catch (error) {
    throw new CannotRun(`cannot read the spec ${path}: ${messageOf(error)}`, `check the path, or ${REMEDY}`)
  }
  return /^#\s+(.+)$/m.exec(text)?.[1]
}

/** The Lead's name from the first ticket, reading the issue's title with gh or the spec's heading. */
export function leadName(first: First): string {
  switch (first.kind) {
    case "issue":
      return issueLeadName(first.number, issueTitle(first.number, REMEDY))
    case "brief":
      return briefLeadName(first.path)
    case "spec":
      return specLeadName(first.path, specTitle(first.path))
  }
}
