// The pull request a branch has open on GitHub, as `pr context` and `pr open` read it.

import { CannotRun } from "../cannot-run.ts"
import { gh, said } from "./read.ts"
import { boolean, integer, object, ReplyError, string } from "./reply.ts"

export type PullRequest = { number: number; url: string; title: string; draft: boolean }

/** The first pull request of what `gh pr list` printed, null for none; a reply of another shape stops the command. */
function parsePullRequest(reply: string): PullRequest | null {
  let list: unknown
  try {
    list = JSON.parse(reply)
  } catch {
    throw new ReplyError("the reply of gh pr list is not JSON")
  }
  if (!Array.isArray(list)) {
    throw new ReplyError("the reply of gh pr list is not a list")
  }
  const [first] = list
  if (first === undefined) {
    return null
  }
  const node = object(first, "the first pull request")
  return {
    number: integer(node, "number"),
    url: string(node, "url"),
    title: string(node, "title"),
    draft: boolean(node, "isDraft")
  }
}

/** The pull request the branch has open on GitHub, null for none. */
export function openPullRequest(branch: string): PullRequest | null {
  const listed = gh(["pr", "list", "--head", branch, "--state", "open", "--json", "number,url,title,isDraft"])
  if (listed.status !== 0) {
    throw new CannotRun(
      `gh pr list failed: ${said(listed.stderr)}`,
      "check gh auth status and the network, then call again"
    )
  }
  try {
    return parsePullRequest(listed.stdout)
  } catch (error) {
    if (error instanceof ReplyError) {
      throw new CannotRun(`the reply does not parse: ${error.message}`, "report it with the output of gh --version")
    }
    throw error
  }
}
