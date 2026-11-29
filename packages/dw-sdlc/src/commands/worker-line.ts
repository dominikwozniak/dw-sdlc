// `dw-sdlc worker line`: the line the dev pastes into a new terminal to start a Worker on a Brief, built from
// the main checkout, the config's worker.command, the Worker's name, and the model and effort.

import { mainCheckout, repositoryRoot } from "../agentic-config.ts"
import { badEffort, badModel, modelOf, readBrief } from "../brief-model.ts"
import { CannotRun, readArgs, usageError } from "../cannot-run.ts"
import { type NextStep, stepsEnding } from "../next-step.ts"
import { gh, said } from "../pr/read.ts"
import { sessionConfig } from "../session-config.ts"
import { shellLine } from "../shell-line.ts"
import { briefWorkerName, issueWorkerName } from "../worker-name.ts"
import { NAME } from "../worker/launch.ts"

export const summary = "build the line that starts a Worker on a Brief in a new terminal"

const USAGE = `Usage: dw-sdlc worker line --brief <file> [--ticket #<n>] [--name <name>] [--model <model>]
                          [--effort <effort>] [--json]

Builds the one shell command the dev pastes into a new terminal to start a Worker on a Brief, outside
herdr or anywhere \`worker start\` is not the way:

  cd <main checkout> && <worker.command> --worktree <name> --model <model> --effort <effort> '<the Brief>'

The checkout is the repository's main checkout, also when this runs in a linked worktree. worker.command is
the config's, split on whitespace; a repository with no config gets the defaults of the CLI. The Brief is the
first message, whole, in single quotes. The flags are always there, because they win over the account's
settings.

The model and the effort come from the last line of the Brief that reads Model and effort: \`<model>\`,
\`<effort>\`: <reason>. --model and --effort override it, each its own value. A Brief with no such line takes
worker.model and worker.effort of the config. A line whose model is no model name (empty, a flag, or a
<placeholder>) or whose effort is no effort is exit 2, unless a flag overrides that value.

The name is worker-<n>-<slug> for --ticket #<n>, the slug the first words of the issue's title, read with gh;
else worker-<slug> from the Brief's file name. --name wins, 1-32 of a-z, 0-9, - and _; with it, gh is not
called.

Answers one line, or with --json one document: details holds name, cwd, model, effort and line, next
holds { by: "dev", run: "<the start line>" }. The plain line ends with that step.

Exit 0 the line is built. Exit 2 when it cannot run: the Brief cannot be read, its Model and effort line is
bad, gh cannot read the ticket, or no name fits. Under --json exit 2 prints { error, remedy, performed } on
stdout.`

type Cli = {
  help: false
  brief: string
  ticket: number | undefined
  name: string | undefined
  model: string | undefined
  effort: string | undefined
  json: boolean
}

/** The number of an issue given as `#<n>` or `<n>`, undefined for anything else. */
function issueNumber(ticket: string): number | undefined {
  const digits = /^#?([1-9]\d*)$/.exec(ticket)?.[1]
  return digits === undefined ? undefined : Number(digits)
}

function parseCli(argv: string[]): Cli | { help: true } {
  const { values } = readArgs(
    {
      args: argv,
      options: {
        help: { type: "boolean", short: "h" },
        json: { type: "boolean" },
        brief: { type: "string" },
        ticket: { type: "string" },
        name: { type: "string" },
        model: { type: "string" },
        effort: { type: "string" }
      }
    },
    USAGE
  )
  if (values.help === true) {
    return { help: true }
  }
  const { brief, ticket, name, model, effort } = values
  if (brief === undefined) {
    throw usageError("name the Brief file: --brief <file>", USAGE)
  }
  const issue = ticket === undefined ? undefined : issueNumber(ticket)
  if (ticket !== undefined && issue === undefined) {
    throw usageError(`--ticket takes an issue such as #12, not ${JSON.stringify(ticket)}`, USAGE)
  }
  if (name !== undefined && !NAME.test(name)) {
    throw usageError(`--name takes 1-32 of a-z, 0-9, - and _, not ${JSON.stringify(name)}`, USAGE)
  }
  const modelProblem = model === undefined ? undefined : badModel(model)
  if (modelProblem !== undefined) {
    throw usageError(`--model ${modelProblem}`, USAGE)
  }
  const effortProblem = effort === undefined ? undefined : badEffort(effort)
  if (effortProblem !== undefined) {
    throw usageError(`--effort ${effortProblem}`, USAGE)
  }
  return { help: false, brief, ticket: issue, name, model, effort, json: values.json === true }
}

/** `text` as one POSIX word in single quotes, whatever it holds: the Brief is always quoted whole. */
function singleQuoted(text: string): string {
  return `'${text.replaceAll("'", `'\\''`)}'`
}

/** The title of issue `number`, read with gh. */
function titleOf(number: number): string {
  const read = gh(["issue", "view", String(number), "--json", "title"])
  if (read.status !== 0) {
    throw new CannotRun(
      `gh cannot read issue #${number}: ${said(read.stderr)}`,
      "check the number, or name the Worker with --name"
    )
  }
  let title: unknown
  try {
    const reply: unknown = JSON.parse(read.stdout)
    title = typeof reply === "object" && reply !== null && "title" in reply ? reply.title : undefined
  } catch {
    title = undefined
  }
  if (typeof title !== "string") {
    throw new CannotRun(`gh answered no title for issue #${number}`, "name the Worker with --name")
  }
  return title
}

/** The Worker's name: `--name`, else from the issue's title, else from the Brief's file name. */
function nameOf({ name, ticket, brief }: Cli): string {
  const built = name ?? (ticket === undefined ? briefWorkerName(brief) : issueWorkerName(ticket, titleOf(ticket)))
  if (!NAME.test(built)) {
    throw new CannotRun(`${JSON.stringify(built)} is no Worker name`, "name the Worker with --name")
  }
  return built
}

export function run(argv: string[]): number {
  const cli = parseCli(argv)
  if (cli.help) {
    process.stdout.write(`${USAGE}\n`)
    return 0
  }
  const text = readBrief(cli.brief)
  const root = repositoryRoot(process.cwd())
  const { worker } = sessionConfig(root)
  const command = worker.command.split(/\s+/).filter(Boolean)
  if (command.length === 0) {
    throw new CannotRun("worker.command holds no command", "set it in .ai/agentic.config.local.json, or remove the key")
  }
  const fromBrief = modelOf(text, cli.brief, cli)
  const model = cli.model ?? fromBrief.model ?? worker.model
  const effort = cli.effort ?? fromBrief.effort ?? worker.effort
  const name = nameOf(cli)
  const cwd = mainCheckout(root) ?? root
  const flags = shellLine([...command, "--worktree", name, "--model", model, "--effort", effort])
  const line = `cd ${shellLine([cwd])} && ${flags} ${singleQuoted(text.trimEnd())}`

  const next: NextStep[] = [{ by: "dev", run: line }]
  if (cli.json) {
    process.stdout.write(`${JSON.stringify({ details: { name, cwd, model, effort, line }, next }, null, 2)}\n`)
  } else {
    process.stdout.write(`${name} on ${model} at ${effort} effort${stepsEnding(next)}\n`)
  }
  return 0
}
