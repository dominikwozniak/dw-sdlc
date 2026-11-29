// `dw-sdlc pr context`: reads what the title and the body of a pull request need, so `sdlc-pr-open` reads the
// config through no other command and runs no git to build the Primitives block.

import { findRepository, type Footprint, resolveConfig } from "../agentic-config.ts"
import { CannotRun, readArgs } from "../cannot-run.ts"
import { SLOW_LIMIT_MS } from "../exec.ts"
import { asked, git } from "../git.ts"
import { type NextStep, stepsEnding } from "../next-step.ts"
import { defaultBranch, gh, said } from "../pr/read.ts"
import { boolean, integer, object, ReplyError, string } from "../pr/reply.ts"
import { findTemplates, type Template } from "../pr/templates.ts"
import { blockOf, primitivesDiff } from "../primitives-diff.ts"

export const summary =
  "read what a pull request's title and body need: the convention, templates, base, Primitives block"

const USAGE = `Usage: dw-sdlc pr context [--json]

Reads, for the checked-out branch, what its pull request's title and body need. It writes nothing but the remote-tracking ref its fetch updates:
  commit      convention and pattern of the config, null for each one it does not set
  footprint   github or local
  base        baseBranch of the config, else the default branch gh names
  branch      its name, its upstream (null for none) and, under footprint local, rename: a worktree-<...> branch
              as Claude Code names a Worker's, whose upstream is not origin/<branch>, gets the slug of the
              Worker's name, worker-<issue>-<slug> or worker-<slug>, as the branch name it takes before its
              first push
  pullRequest number, url, title and draft of the open pull request of the branch, null for none
  templates   each pull request template found, as GitHub finds one: pull_request_template.md of any case or a
              PULL_REQUEST_TEMPLATE/ folder of .md files, in .github/, the root or docs/; each with its path and text
  primitives  block, the Primitives block of the change since origin/<base>, null for none; reason, when
              the catalogue is invalid and the block was left out. It runs git fetch origin <base> first.

One line a field, ending with the next steps, each marked agent or dev. With --json one document:
{ details, next }. next is, for the agent, the title, the body written to a file, then
dw-sdlc pr open --title <title> --body-file <file> [--draft] [--branch <new>] --json, <title> its blank.

Exit 0 with the answer, 2 when it cannot run: on a detached HEAD, with no origin, when the fetch or gh fails.
Under --json exit 2 prints { error, remedy, performed } on stdout; performed is empty: the fetch alone is repeated safely.`

type PullRequest = { number: number; url: string; title: string; draft: boolean }
type Primitives = { block: string | null; reason?: string }

type Cli = { help: boolean; json: boolean }

function parseCli(argv: string[]): Cli {
  const { values } = readArgs(
    { args: argv, options: { help: { type: "boolean", short: "h" }, json: { type: "boolean" } } },
    USAGE
  )
  return { help: values.help === true, json: values.json === true }
}

/** The base branch: `baseBranch` of the config, else the default branch gh names for the repository. */
function baseOf(configured: string): string {
  if (configured !== "" && configured !== "auto") {
    return configured
  }
  return defaultBranch()
}

function fetchBase(root: string, base: string): void {
  if (asked(root, ["remote", "get-url", "origin"]) === undefined) {
    throw new CannotRun("the repository has no remote named origin", "add one with git remote add origin <url>")
  }
  const fetched = git(root, ["fetch", "--quiet", "origin", base], { limitMs: SLOW_LIMIT_MS })
  if ("error" in fetched) {
    throw new CannotRun(
      `git fetch origin ${base} failed: ${fetched.said}`,
      "check the network and the base, then call again"
    )
  }
}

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
function openPullRequest(branch: string): PullRequest | null {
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

/** The slug of a Worker's name: `worker-<issue>-<slug>` and `worker-<slug>` give `<slug>`. */
function slugOf(branch: string): string | undefined {
  const name = branch.slice("worktree-".length)
  const slug = /^worker-(?:\d+-)?(.+)$/.exec(name)?.[1] ?? name
  return slug === "" ? undefined : slug
}

/** The rename candidate: a `worktree-<...>` branch under footprint local whose upstream is not `origin/<branch>`. */
function renameOf(branch: string, upstream: string | null, footprint: Footprint): string | undefined {
  if (footprint !== "local" || !branch.startsWith("worktree-") || upstream === `origin/${branch}`) {
    return undefined
  }
  return slugOf(branch)
}

function primitivesOf(root: string, base: string): Primitives {
  const answer = primitivesDiff(root, `origin/${base}`)
  if ("none" in answer) {
    return { block: null }
  }
  if ("problems" in answer) {
    return { block: null, reason: answer.problems.join("; ") }
  }
  return { block: blockOf(answer) }
}

const NEXT: NextStep[] = [
  { by: "agent", do: "write the title from details.commit: the subject the commit convention asks for" },
  {
    by: "agent",
    do: "write the body to a file outside the repository: fill details.templates, or the fixed shape when there is none, with details.primitives.block in it"
  },
  { by: "agent", run: "dw-sdlc pr open --title <title> --body-file <file> [--draft] [--branch <new>] --json" }
]

type PrContext = {
  commit: { convention: string | null; pattern: string | null }
  footprint: Footprint
  base: string
  branch: { name: string; upstream: string | null; rename?: string }
  pullRequest: PullRequest | null
  templates: Template[]
  primitives: Primitives
}

function plainLines({ commit, footprint, base, branch, pullRequest, templates, primitives }: PrContext): string[] {
  const { convention, pattern } = commit
  return [
    `branch ${branch.name}, ${branch.upstream === null ? "no upstream" : `upstream ${branch.upstream}`}, base ${base}`,
    ...(branch.rename === undefined ? [] : [`rename ${branch.name} to ${branch.rename}`]),
    `convention ${convention ?? "none"}, ${pattern === null ? "no pattern" : `pattern ${pattern}`}`,
    `footprint ${footprint}`,
    `templates ${templates.length === 0 ? "none" : templates.map(({ path }) => path).join(", ")}`,
    primitives.block === null
      ? `primitives ${primitives.reason === undefined ? "none" : `left out: ${primitives.reason}`}`
      : `primitives block of ${primitives.block.split("\n").length} lines`,
    pullRequest === null
      ? "no open pull request"
      : `open pull request #${pullRequest.number} ${pullRequest.url}${pullRequest.draft ? " (draft)" : ""}`
  ]
}

export function run(argv: string[]): number {
  const cli = parseCli(argv)
  if (cli.help) {
    process.stdout.write(`${USAGE}\n`)
    return 0
  }

  const root = findRepository(process.cwd())
  if (root === undefined) {
    throw new CannotRun(`no git repository holds ${process.cwd()}`, "run it from a checkout")
  }
  const name = asked(root, ["rev-parse", "--abbrev-ref", "HEAD"])
  if (name === undefined || name === "HEAD") {
    throw new CannotRun(
      "HEAD is detached: no branch to open a pull request for",
      "switch to the branch with git switch"
    )
  }
  const { config } = resolveConfig(root)
  const base = baseOf(config.baseBranch)
  fetchBase(root, base)

  const upstream = asked(root, ["rev-parse", "--abbrev-ref", "@{u}"]) ?? null
  const rename = renameOf(name, upstream, config.footprint)
  const answer: PrContext = {
    commit: { convention: config.commit.convention ?? null, pattern: config.commit.pattern ?? null },
    footprint: config.footprint,
    base,
    branch: { name, upstream, ...(rename === undefined ? {} : { rename }) },
    pullRequest: openPullRequest(name),
    templates: findTemplates(root),
    primitives: primitivesOf(root, base)
  }

  if (cli.json) {
    process.stdout.write(`${JSON.stringify({ details: answer, next: NEXT }, null, 2)}\n`)
  } else {
    const lines = plainLines(answer)
    const last = lines.pop() ?? ""
    process.stdout.write(`${[...lines, `${last}${stepsEnding(NEXT)}`].join("\n")}\n`)
  }
  return 0
}
