// The tickets of a Delegation, read: each issue with one `gh issue view`, an issue with open sub-issues turned
// into its sub-issues, and a spec or Brief file taken as one ticket with no read.

import { basename } from "node:path"

import { CannotRun } from "../cannot-run.ts"
import { isObject, type JsonObject, parseObject } from "../json-text.ts"
import { gh, said } from "../pr/read.ts"
import { type Item, sourceOf, type Word } from "./delegation-items.ts"

/** The fields of an issue the plan reads. */
const FIELDS = "number,title,state,labels,subIssues,blockedBy"
/** The labels that say a ticket needs a human or more information first. */
const NOT_READY = ["ready-for-human", "needs-info"]

/** Another issue as an issue's `subIssues` or `blockedBy` names it. */
type Linked = { number: number; open: boolean }

export type Ticket = {
  /** `#12`, or the path of a spec or Brief file. */
  source: string
  /** The issue's number; none for a file. */
  number: number | undefined
  title: string
  /** The dev's word for this ticket alone, or the one its parent issue carried. */
  word: Word
  /** Why the read alone skips it: the issue is closed, or labelled as not ready. */
  skip: string | undefined
  /** The open and closed issues it is blocked by. */
  blockedBy: Linked[]
}

type Issue = {
  number: number
  title: string
  open: boolean
  labels: string[]
  subIssues: Linked[]
  blockedBy: Linked[]
}

function linked(value: unknown): Linked[] {
  const nodes = isObject(value) ? value.nodes : value
  return (Array.isArray(nodes) ? nodes : []).flatMap((node: unknown) =>
    isObject(node) && typeof node.number === "number" ? [{ number: node.number, open: node.state === "OPEN" }] : []
  )
}

function issueOf(number: number, reply: JsonObject): Issue {
  const { title, state, labels } = reply
  if (typeof title !== "string" || typeof state !== "string") {
    throw new CannotRun(`gh answered no title or state for issue #${number}`, "check gh --version")
  }
  return {
    number,
    title,
    open: state === "OPEN",
    labels: (Array.isArray(labels) ? labels : []).flatMap((label: unknown) =>
      isObject(label) && typeof label.name === "string" ? [label.name] : []
    ),
    subIssues: linked(reply.subIssues),
    blockedBy: linked(reply.blockedBy)
  }
}

/** Issue `number`, read with gh. */
function readIssue(number: number): Issue {
  const read = gh(["issue", "view", String(number), "--json", FIELDS])
  if (read.status !== 0) {
    throw new CannotRun(`gh cannot read issue #${number}: ${said(read.stderr)}`, "check the number, and gh auth status")
  }
  const reply = parseObject(read.stdout)
  if (reply === undefined) {
    throw new CannotRun(`gh answered no issue for #${number}`, "check gh --version")
  }
  return issueOf(number, reply)
}

function skipOf({ open, labels }: Issue): string | undefined {
  if (!open) {
    return "closed"
  }
  const label = NOT_READY.find((name) => labels.includes(name))
  return label === undefined ? undefined : `labelled ${label}`
}

/**
 * The tickets of `items` in the order given, an issue with open sub-issues replaced by those, each read the
 * same way, and carrying its parent's word where it has none of its own. One ticket appears once.
 */
export function readTickets(items: Item[]): Ticket[] {
  const own = new Map<number, Word>()
  for (const item of items) {
    if (item.kind === "issue") {
      own.set(item.number, item.word)
    }
  }
  const tickets: Ticket[] = []
  const seen = new Set<number>()

  const add = (number: number, inherited: Word): void => {
    if (seen.has(number)) {
      return
    }
    seen.add(number)
    const issue = readIssue(number)
    const word = own.get(number) ?? inherited
    const open = issue.subIssues.filter((sub) => sub.open)
    if (open.length > 0) {
      for (const sub of open) {
        add(sub.number, word)
      }
      return
    }
    tickets.push({
      source: `#${number}`,
      number,
      title: issue.title,
      word,
      skip: skipOf(issue),
      blockedBy: issue.blockedBy
    })
  }

  for (const item of items) {
    if (item.kind === "issue") {
      add(item.number, {})
    } else if (item.kind === "file" && !tickets.some((ticket) => ticket.source === sourceOf(item))) {
      tickets.push({
        source: item.path,
        number: undefined,
        title: basename(item.path),
        word: {},
        skip: undefined,
        blockedBy: []
      })
    }
  }
  return tickets
}
