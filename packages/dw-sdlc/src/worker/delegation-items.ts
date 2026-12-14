// What a Lead hands `worker plan`: tickets, each with the dev's word, and a word with no ticket. The same items
// make the label `dw-sdlc.tickets` of the Lead's terminal, `#12,#13:opus/medium,/tmp/x/brief.md`, comma apart.

import { statSync } from "node:fs"
import { resolve } from "node:path"

import { WORKER_EFFORTS } from "../agentic-config.ts"
import { badEffort, badModel } from "../brief-model.ts"
import { CannotRun } from "../cannot-run.ts"

/** The model and the effort a word sets; a half the word leaves out is undefined. */
export type Word = { model?: string; effort?: string }

export type Item =
  | { kind: "issue"; number: number; word: Word }
  | { kind: "file"; path: string }
  /** The dev's word with no ticket, which applies to every Worker of the Delegation. */
  | { kind: "word"; word: Word }

/** The ticket of `#<n>`, the number alone allowed, and the word after its colon. */
const ISSUE = /^#?([1-9]\d*)(?::(.*))?$/

/** What a word with no value for a half says, as `opus/medium`, `opus` or `/medium`. */
export function wordText({ model, effort }: Word): string {
  if (model !== undefined && effort !== undefined) {
    return `${model}/${effort}`
  }
  return model ?? (effort === undefined ? "" : `/${effort}`)
}

/**
 * The model and effort a dev's word sets: `opus/medium`, `opus`, `/medium`, or a lone `medium`, which is an
 * effort when it names one. A word that is no model or no effort is a problem.
 */
export function parseWord(text: string): Word | { problem: string } {
  const slash = text.indexOf("/")
  const model = slash === -1 ? (WORKER_EFFORTS.some((effort) => effort === text) ? "" : text) : text.slice(0, slash)
  const effort = slash === -1 ? (model === "" ? text : "") : text.slice(slash + 1)
  const problem = (model === "" ? undefined : badModel(model)) ?? (effort === "" ? undefined : badEffort(effort))
  if (problem !== undefined) {
    return { problem: `${JSON.stringify(text)}: ${problem}` }
  }
  if (model.toLowerCase().endsWith(".md")) {
    return { problem: `${JSON.stringify(text)} is no model, effort or ticket, and no such file exists` }
  }
  return { ...(model === "" ? {} : { model }), ...(effort === "" ? {} : { effort }) }
}

function isFile(path: string): boolean {
  return statSync(path, { throwIfNoEntry: false })?.isFile() === true
}

/** The ticket a match of `ISSUE` names, with the word after its colon. */
function issueItem(match: RegExpExecArray): Item | { problem: string } {
  const word = parseWord(match[2] ?? "")
  return "problem" in word ? word : { kind: "issue", number: Number(match[1]), word }
}

function wordItem(text: string): Item | { problem: string } {
  const word = parseWord(text)
  return "problem" in word ? word : { kind: "word", word }
}

/** A key of another tracker, such as Jira's `VER-2681`, which the plan cannot read. */
const FOREIGN_KEY = /^[A-Z][A-Z0-9]*-[1-9]\d*$/

/**
 * The item a word of the command line names: a ticket, the path of a spec or Brief file, or the dev's word. A
 * path is a file that exists or a name ending in `.md`, so a Brief the plan asks for later is a ticket already.
 */
export function parseArgument(text: string): Item | { problem: string } {
  const issue = ISSUE.exec(text)
  if (issue !== null) {
    return issueItem(issue)
  }
  if (FOREIGN_KEY.test(text)) {
    return {
      problem: `${JSON.stringify(text)} is a key of another tracker, which the plan cannot read: hand it as the path of a spec or Brief file that names it`
    }
  }
  if (isFile(text) || text.toLowerCase().endsWith(".md")) {
    const path = resolve(text)
    return path.includes(",")
      ? { problem: `${path} holds a comma, which a ticket's path cannot` }
      : { kind: "file", path }
  }
  return wordItem(text)
}

/** The item a part of the label names: a ticket, a path, or the dev's word. */
function parseStored(part: string): Item | { problem: string } {
  const issue = ISSUE.exec(part)
  if (issue !== null) {
    return issueItem(issue)
  }
  return part.startsWith("/") ? { kind: "file", path: part } : wordItem(part)
}

/** The items of the label `value` holds; one that reads as none stops the command. */
export function parseLabel(value: string): Item[] {
  return value
    .split(",")
    .filter((part) => part !== "")
    .map((part) => {
      const item = parseStored(part)
      if ("problem" in item) {
        throw new CannotRun(
          `the label dw-sdlc.tickets holds ${JSON.stringify(part)}: ${item.problem}`,
          "set it again with dw-sdlc worker plan <tickets>"
        )
      }
      return item
    })
}

/** The ticket `source` an item is known by: `#12` or a path; the dev's word has none. */
export function sourceOf(item: Item): string | undefined {
  if (item.kind === "issue") {
    return `#${item.number}`
  }
  return item.kind === "file" ? item.path : undefined
}

/** The label text of `items`. */
export function labelOf(items: Item[]): string {
  return items
    .map((item) => {
      if (item.kind === "word") {
        return wordText(item.word)
      }
      const word = item.kind === "issue" ? wordText(item.word) : ""
      return `${sourceOf(item)}${word === "" ? "" : `:${word}`}`
    })
    .join(",")
}

/**
 * `held` with `added` after it: a ticket already held keeps its place, and takes the new word when the new
 * item carries one; the dev's word with no ticket replaces the one held.
 */
export function merge(held: Item[], added: Item[]): Item[] {
  const items = [...held]
  for (const item of added) {
    const at = items.findIndex((one) => one.kind === item.kind && sourceOf(one) === sourceOf(item))
    if (at === -1) {
      items.push(item)
    } else if (item.kind !== "file" && wordText(item.word) !== "") {
      items[at] = item
    }
  }
  return items
}

/** The dev's word with no ticket, the last one when there are several. */
export function wordOf(items: Item[]): Word {
  return items.findLast((item) => item.kind === "word")?.word ?? {}
}
