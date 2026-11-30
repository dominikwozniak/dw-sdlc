// The replies `dw-sdlc pr review` reads from gh, and the review it posts: the file `/sdlc-pr-review` writes,
// checked line by line against the head's changed lines, published as one COMMENT review whose body
// carries the marker a later re-check reads.

import { mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { CannotRun } from "./cannot-run.ts"
import { git } from "./git.ts"
import { gh, said } from "./pr/read.ts"
import { fieldOf, integer, object, ReplyError, rootOf, shown, string, stringOrNull } from "./pr/reply.ts"
import { markerOf, onChangedLine, type Ranges } from "./review-scope.ts"

/** An open pull request as `pr review` reads it; `body` is its author's stated intent. */
export type ViewedPr = {
  number: number
  url: string
  title: string
  body: string
  repo: string
  base: string
  head: string
  closes: number[]
}

/** One thread the review opens: a Finding left open, on a line the change adds or changes. */
export type Thread = { path: string; line: number; body: string }
/** The review `/sdlc-pr-review` writes to a file for --post. */
export type Review = { body: string; threads: Thread[] }

const REPLY_REMEDY = "report it with the output of gh --version"
const SHAPE = "write it as { body, threads: [{ path, line, body }] }"

/** What `parse` returns; a reply of another shape stops the command, naming the field. */
export function parsed<T>(parse: () => T, remedy = REPLY_REMEDY): T {
  try {
    return parse()
  } catch (error) {
    if (error instanceof ReplyError) {
      throw new CannotRun(`the reply does not parse: ${error.message}`, remedy)
    }
    throw error
  }
}

function list(value: unknown, at: string): unknown[] {
  if (!Array.isArray(value)) {
    throw new ReplyError(`${at} is ${shown(value)}, not a list`)
  }
  return value
}

/** The pull request of what `gh pr view --json` printed, with its state. */
export function parseView(reply: string): ViewedPr & { state: string } {
  const root = rootOf(reply, "the reply of gh pr view")
  const url = string(root, "url")
  const repo = /^https:\/\/[^/]+\/([^/]+\/[^/]+)\/pull\/\d+/.exec(url)?.[1]
  if (repo === undefined) {
    throw new ReplyError(`url is ${shown(url)}, not the address of a pull request`)
  }
  const closing = fieldOf(root, "closingIssuesReferences")
  return {
    number: integer(root, "number"),
    url,
    title: string(root, "title"),
    body: string(root, "body"),
    state: string(root, "state"),
    repo,
    base: string(root, "baseRefName"),
    head: string(root, "headRefOid"),
    closes: list(closing.value, closing.at).map((issue, index) =>
      integer(object(issue, `${closing.at}[${index}]`), "number")
    )
  }
}

/** The bodies of the reviews `gh api --paginate --slurp` printed, page by page, oldest first. */
export function reviewBodies(reply: string): string[] {
  let pages: unknown
  try {
    pages = JSON.parse(reply)
  } catch {
    throw new ReplyError("the reply of the reviews is not JSON")
  }
  return list(pages, "reviews")
    .flatMap((page, index) => list(page, `reviews[${index}]`))
    .map((review, index) => stringOrNull(object(review, `reviews[${index}]`), "body") ?? "")
}

/** The review in `text`: a body and each thread's path, line and body. */
export function parseReview(text: string): Review {
  const root = rootOf(text, "the review")
  const threads = fieldOf(root, "threads")
  return {
    body: string(root, "body"),
    threads: list(threads.value, threads.at).map((item, index) => {
      const thread = object(item, `${threads.at}[${index}]`)
      const line = integer(thread, "line")
      if (line < 1) {
        throw new ReplyError(`${thread.at}.line is ${line}, not a line of the file`)
      }
      return { path: string(thread, "path"), line, body: string(thread, "body") }
    })
  }
}

/** The review in `file`; a file that cannot be read or parsed stops the command before anything posts. */
export function readReview(file: string): Review {
  let text: string
  try {
    text = readFileSync(file, "utf8")
  } catch {
    throw new CannotRun(`cannot read ${file}`, "write the review to that file, then call again")
  }
  return parsed(() => parseReview(text), SHAPE)
}

/** The body as posted: the review's own, then the head it read, then the marker a re-check finds. */
export function postedBody(body: string, reviewed: string): string {
  return `${body.trimEnd()}\n\nReviewed: \`${reviewed.slice(0, 7)}\`\n${markerOf(reviewed)}\n`
}

/**
 * Posts `review` on the pull request's head as one COMMENT review, each thread on the right side of its
 * line. GitHub refuses a thread off the diff and a request for changes on the viewer's own pull request,
 * so a thread off the head's changed lines stops it first and the event is always COMMENT.
 */
export function postReview(
  root: string,
  pr: ViewedPr,
  review: Review,
  { reviewed, ranges }: { reviewed: string; ranges: Ranges }
): { url: string; threads: number; reviewed: string } {
  if ("error" in git(root, ["merge-base", "--is-ancestor", reviewed, "HEAD"])) {
    throw new CannotRun(
      `--reviewed ${reviewed.slice(0, 7)} is not in the history of the head ${pr.head.slice(0, 7)}`,
      "name the head the review read, as pr review answered it"
    )
  }
  const off = review.threads.filter(({ path, line }) => !onChangedLine(ranges, path, line))
  if (off.length > 0) {
    throw new CannotRun(
      `a thread is off the changed lines of the head: ${off.map(({ path, line }) => `${path}:${line}`).join(", ")}`,
      "anchor each on the changed line that causes it, or move it into the body"
    )
  }
  const payload = {
    commit_id: pr.head,
    event: "COMMENT",
    body: postedBody(review.body, reviewed),
    comments: review.threads.map(({ path, line, body }) => ({ path, line, side: "RIGHT", body }))
  }
  const file = join(mkdtempSync(join(tmpdir(), "dw-sdlc-review-")), "review.json")
  writeFileSync(file, JSON.stringify(payload))
  const posted = gh(["api", "-X", "POST", `repos/${pr.repo}/pulls/${pr.number}/reviews`, "--input", file])
  if (posted.status !== 0) {
    throw new CannotRun(`GitHub refused the review: ${said(posted.stderr)}`, "check gh auth status, then call again")
  }
  const url = parsed(() => string(rootOf(posted.stdout, "the reply of the review"), "html_url"))
  return { url, threads: review.threads.length, reviewed }
}
