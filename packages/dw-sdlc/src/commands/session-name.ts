// `dw-sdlc session name`: names the calling session, a herdr terminal, as a Lead or a Worker: it builds the name
// from a topic, then sets the role label, the name label and the tab.

import { CannotRun, readArgs, usageError } from "../cannot-run.ts"
import { type NextStep, stepsEnding } from "../next-step.ts"
import { labelTerminal, lead, readTerminal } from "../worker/herdr.ts"
import { type Role, ROLES, TAB_WAIT } from "../worker/launch.ts"
import { nameTab } from "../worker/tabs.ts"

export const summary = "name this session as a Lead or a Worker in herdr"

const USAGE = `Usage: dw-sdlc session name <topic> --role lead|worker [--json]

Names the calling session, the terminal $HC_TERMINAL_ID, and no other. It builds the name from the topic:
lowercase, with the prefix of the role (lead- or worker-) added when the topic lacks it, cut to 32 characters.
The name is 1-32 of a-z, 0-9, - and _, so a topic with any other character is exit 2. It reads
the name herdr holds with hc get, and when that differs it runs hc label with role=<role>
and name=<name>, then renames the tab holding the terminal in the herdr window, which it looks for up to ${TAB_WAIT} seconds. A tab it cannot rename keeps herdr's name, said on stderr and no failure. When
herdr already holds the name it renames nothing; it sets the role label only if that differs.

The label role=worker on a session the dev started by hand makes it a Worker by name only: no Lead lists
it in worker ls, since hc has no way to give a terminal a parent afterwards.

Needs a terminal herdr started ($HC_TERMINAL_ID) with hc and herdr-app on PATH. It refuses outside herdr,
exit 2 with a remedy, and nowhere else: a Worker and a session in a linked worktree may name themselves,
so a session the dev started by hand in a worktree can still take a role.

Answers one line, or with --json one document: details holds name, previous (the name herdr held, null for
none) and renamed (false when herdr already held the name), next holds one step for the agent. The plain
line ends with that step.

Exit 0 named, or the name already held. Exit 2 when it cannot run: outside herdr, a bad topic or role, or hc
refuses. Under --json exit 2 prints { error, remedy, performed } on stdout.`

/** The most characters of a name. */
const MAX_NAME = 32
/** The characters a topic may hold, checked before the cut so one past the 32nd is no secret. */
const TOPIC = /^[a-z0-9_-]*$/

/** `role` as a `Role`, or undefined when it names none. */
function roleOf(role: string | undefined): Role | undefined {
  return ROLES.find((candidate) => candidate === role)
}

/** The name of a session of `role` for `topic`: lowercase, the role's prefix added when it lacks it, at most 32 characters. */
export function sessionName(topic: string, role: Role): string {
  const lower = topic.toLowerCase()
  const prefix = `${role}-`
  return (lower.startsWith(prefix) ? lower : `${prefix}${lower}`).slice(0, MAX_NAME)
}

type Cli = { help: false; name: string; role: Role; json: boolean }

function parseCli(argv: string[]): Cli | { help: true } {
  const { values, positionals } = readArgs(
    {
      args: argv,
      options: { help: { type: "boolean", short: "h" }, json: { type: "boolean" }, role: { type: "string" } },
      allowPositionals: true
    },
    USAGE
  )
  if (values.help === true) {
    return { help: true }
  }
  const [topic, ...extra] = positionals
  if (topic === undefined || extra.length > 0) {
    throw usageError(`give one topic, not ${JSON.stringify(positionals.join(" "))}`, USAGE)
  }
  const role = roleOf(values.role)
  if (role === undefined) {
    throw usageError(`--role takes lead or worker, not ${JSON.stringify(values.role ?? "")}`, USAGE)
  }
  if (!TOPIC.test(topic.toLowerCase())) {
    throw usageError(`the topic ${JSON.stringify(topic)} holds a character outside a-z, 0-9, - and _`, USAGE)
  }
  const name = sessionName(topic, role)
  return { help: false, name, role, json: values.json === true }
}

export async function run(argv: string[]): Promise<number> {
  const cli = parseCli(argv)
  if (cli.help) {
    process.stdout.write(`${USAGE}\n`)
    return 0
  }
  const { name, role } = cli
  const caller = lead()
  const held = readTerminal(caller)
  if ("gone" in held) {
    throw new CannotRun(held.gone)
  }
  const previous = held.name ?? null
  const renamed = previous !== name
  let tab: Awaited<ReturnType<typeof nameTab>> = "renamed"
  if (renamed || held.role !== role) {
    const refused = labelTerminal(caller, { role, name })
    if (refused !== undefined) {
      throw new CannotRun(refused)
    }
  }
  if (renamed) {
    tab = await nameTab(caller, name, TAB_WAIT)
  }
  const next: NextStep[] = [
    {
      by: "agent",
      do: renamed
        ? "tell the dev the name and where the topic came from"
        : "tell the dev this session already has that name"
    }
  ]
  if (cli.json) {
    process.stdout.write(`${JSON.stringify({ details: { name, previous, renamed }, next }, null, 2)}\n`)
  } else {
    const said = renamed ? `named ${caller} ${name} (role=${role})` : `${caller} already holds ${name}`
    process.stdout.write(`${said}${stepsEnding(next)}\n`)
  }
  if (tab !== "renamed") {
    process.stderr.write(`dw-sdlc session name: ${tab.kept}\n`)
  }
  return 0
}
