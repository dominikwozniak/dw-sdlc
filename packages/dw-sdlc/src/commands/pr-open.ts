// `dw-sdlc pr open`: the one write a pull request needs. It renames the branch when asked, pushes it with `-u` to its
// own name and creates the pull request or edits the open one, so `sdlc-pr-open` builds no push, no rename and no
// `gh pr` call. Its push runs where no guard sees it, so it refuses the base and a protected branch itself.

import { statSync } from "node:fs"

import { findRepository, resolveConfig } from "../agentic-config.ts"
import { CannotRun, readArgs, usageError } from "../cannot-run.ts"
import { SLOW_LIMIT_MS } from "../exec.ts"
import { asked, git, must } from "../git.ts"
import { type NextStep, stepsEnding } from "../next-step.ts"
import { openPullRequest, type PullRequest } from "../pr/open-pull-request.ts"
import { baseOf, gh, said } from "../pr/read.ts"

export const summary = "rename, push and open a pull request, or edit the open one"

const USAGE = `Usage: dw-sdlc pr open --title <title> --body-file <file> [--draft] [--branch <new>] [--json]

Makes the one write a pull request needs, for the checked-out branch, in this order:
  --branch    renames the branch to <new> first, when it differs; git refuses a name it cannot use or one taken
  push        git push -u origin refs/heads/<branch>:refs/heads/<branch>: the full ref on both sides, so it goes to
              the branch's own name whatever its upstream, push.default or remote.origin.push say
  create      with no open pull request: gh pr create --base <base> --head <branch> --title <title> --body-file
              <file>, with --draft when given; <base> is baseBranch of the config, else the default branch gh names
  edit        with one open: gh pr edit <n> --title <title> --body-file <file>; --draft changes nothing there
--title and --body-file are required: the title and the file holding the body, which must exist before anything runs.
It reads first, the open pull request and the base, so a read that fails leaves the branch as it was.
It refuses, before any write and with a pull request open too, when the checked-out branch or <new> is the base or
one of guardrails.protectedBranches: nothing is pushed there and neither is renamed. Create a branch of your own
with git switch -c <branch>, then call again.

One line for the branch, one for the pull request, ending with the next steps, each marked agent or dev. With
--json one document: { details, next }. details holds branch (name, and renamedFrom when it was renamed), pushed
(origin/<branch>) and pullRequest (number, url, action created or edited, draft). next is, for the dev,
/sdlc-pr-ship <n>.

Exit 0 with the answer, 2 when it cannot run: on a detached HEAD, on the base or a protected branch, a missing title
or body file, a rename, push or gh call that fails. Under --json exit 2 prints { error, remedy, performed } on stdout;
performed lists, in order, what ran before the stop, as git branch -m <old> <new>, the git push above, gh pr create.
A stop after the push leaves the pushed branch, and one at gh pr create may have created the pull request:
gh pr list --head <branch> tells.`

type Cli = { help: boolean; json: boolean; draft: boolean; title: string; bodyFile: string; branch: string | undefined }

function parseCli(argv: string[]): Cli {
  const { values } = readArgs(
    {
      args: argv,
      options: {
        help: { type: "boolean", short: "h" },
        json: { type: "boolean" },
        draft: { type: "boolean" },
        title: { type: "string" },
        "body-file": { type: "string" },
        branch: { type: "string" }
      }
    },
    USAGE
  )
  const cli = {
    help: values.help === true,
    json: values.json === true,
    draft: values.draft === true,
    title: values.title?.trim() ?? "",
    bodyFile: values["body-file"] ?? "",
    branch: values.branch?.trim()
  }
  if (cli.help) {
    return cli
  }
  if (cli.title === "") {
    throw usageError("--title is required", USAGE)
  }
  if (cli.bodyFile === "") {
    throw usageError("--body-file is required", USAGE)
  }
  if (cli.branch === "") {
    throw usageError("--branch takes the new name", USAGE)
  }
  return cli
}

/** What ran so far, in the words `performed` lists. A stop inside `step` carries them. */
function stopping<T>(performed: string[], step: () => T): T {
  try {
    return step()
  } catch (error) {
    if (error instanceof CannotRun) {
      throw new CannotRun(error.message, error.remedy, { ...error.detail, performed: [...performed] })
    }
    throw error
  }
}

/**
 * The checked-out branch, undefined on a detached HEAD. Read from the full ref: the short name of a branch that
 * shares it with a tag is `heads/<name>`, which `git push` still takes to `<name>`.
 */
function checkedOut(root: string): string | undefined {
  return asked(root, ["symbolic-ref", "--quiet", "HEAD"])?.replace(/^refs\/heads\//, "")
}

/** Stops when a name the command would push or rename is the base or a protected branch. */
function refuseBaseOrProtected(names: string[], refused: string[]): void {
  const hit = names.find((name) => refused.includes(name))
  if (hit !== undefined) {
    throw new CannotRun(
      `${hit} is the base or a protected branch: pr open neither pushes nor renames it`,
      "create a branch with git switch -c <branch>, then call again"
    )
  }
}

/** Renames the branch `from` to `to`, as git does it; a name git refuses stops the command before any write. */
function rename(root: string, from: string, to: string): void {
  if (asked(root, ["check-ref-format", "--branch", to]) === undefined) {
    throw new CannotRun(`${JSON.stringify(to)} is not a branch name git accepts`, "name the branch with --branch <new>")
  }
  must(root, ["branch", "-m", from, to])
}

/** Pushes `branch` to its own name and returns the command as `performed` lists it. */
function push(root: string, branch: string): string {
  // Both sides in full: git maps a bare name through push.default and remote.origin.push, and reads a leading + as force.
  const args = ["push", "-u", "origin", `refs/heads/${branch}:refs/heads/${branch}`]
  const command = `git ${args.join(" ")}`
  const pushed = git(root, args, { limitMs: SLOW_LIMIT_MS, whole: true })
  if ("error" in pushed) {
    throw new CannotRun(`${command} failed: ${pushed.said}`, "fix what git said, then call again")
  }
  return command
}

/** The number of the pull request `gh pr create` printed the URL of. */
function createdNumber(stdout: string, branch: string): { number: number; url: string } {
  const url = stdout
    .split("\n")
    .map((line) => line.trim())
    .findLast((line) => /\/pull\/\d+$/.test(line))
  const number = url === undefined ? undefined : Number(url.slice(url.lastIndexOf("/") + 1))
  if (url === undefined || number === undefined) {
    throw new CannotRun(
      "gh pr create printed no pull request URL",
      `the pull request may exist: gh pr list --head ${branch} --state open`
    )
  }
  return { number, url }
}

type Opened = { number: number; url: string; action: "created" | "edited"; draft: boolean }

const GH_REMEDY = "check gh auth status and the network, then call again"

/** What `gh pr create` printed. */
function create(branch: string, base: string, cli: Cli): string {
  const created = gh([
    "pr",
    "create",
    "--base",
    base,
    "--head",
    branch,
    "--title",
    cli.title,
    "--body-file",
    cli.bodyFile,
    ...(cli.draft ? ["--draft"] : [])
  ])
  if (created.status !== 0) {
    throw new CannotRun(`gh pr create failed: ${said(created.stderr)}`, GH_REMEDY)
  }
  return created.stdout
}

function edit({ number, url, draft }: PullRequest, cli: Cli): Opened {
  const edited = gh(["pr", "edit", String(number), "--title", cli.title, "--body-file", cli.bodyFile])
  if (edited.status !== 0) {
    throw new CannotRun(`gh pr edit ${number} failed: ${said(edited.stderr)}`, GH_REMEDY)
  }
  return { number, url, action: "edited", draft }
}

type Answer = {
  branch: { name: string; renamedFrom?: string }
  pushed: string
  pullRequest: Opened
}

function plainLines({ branch, pushed, pullRequest }: Answer, next: NextStep[]): string {
  const { name, renamedFrom } = branch
  const first = `branch ${name}${renamedFrom === undefined ? "" : ` (renamed from ${renamedFrom})`}, pushed to ${pushed}`
  const { action, number, url, draft } = pullRequest
  return `${first}\n${action} pull request #${number} ${url}${draft ? " (draft)" : ""}${stepsEnding(next)}\n`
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
  const current = checkedOut(root)
  if (current === undefined) {
    throw new CannotRun(
      "HEAD is detached: no branch to open a pull request for",
      "switch to the branch with git switch"
    )
  }
  if (statSync(cli.bodyFile, { throwIfNoEntry: false })?.isFile() !== true) {
    throw new CannotRun(`--body-file ${cli.bodyFile} is not a file`, "write the body to a file, then call again")
  }

  // Every read comes before the first write, so a read that fails leaves the branch as it was.
  const branch = cli.branch ?? current
  const open = openPullRequest(branch)
  const { baseBranch, guardrails } = resolveConfig(root).config
  const base = baseOf(baseBranch)
  refuseBaseOrProtected([current, branch], [base, ...guardrails.protectedBranches])

  const performed: string[] = []
  stopping(performed, () => {
    if (branch !== current) {
      rename(root, current, branch)
      performed.push(`git branch -m ${current} ${branch}`)
    }
    performed.push(push(root, branch))
  })

  const pullRequest = stopping(performed, (): Opened => {
    if (open !== null) {
      return edit(open, cli)
    }
    const printed = create(branch, base, cli)
    performed.push("gh pr create")
    return { ...createdNumber(printed, branch), action: "created", draft: cli.draft }
  })

  const answer: Answer = {
    branch: { name: branch, ...(branch === current ? {} : { renamedFrom: current }) },
    pushed: `origin/${branch}`,
    pullRequest
  }
  const next: NextStep[] = [{ by: "dev", run: `/sdlc-pr-ship ${pullRequest.number}` }]
  process.stdout.write(cli.json ? `${JSON.stringify({ details: answer, next }, null, 2)}\n` : plainLines(answer, next))
  return 0
}
