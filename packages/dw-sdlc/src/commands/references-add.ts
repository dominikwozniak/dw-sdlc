// `dw-sdlc references add` lands one Reference in one call: the setup's writes, the entry appended to
// `.ai/references.json`, the Router's table rewritten from it, and the Sync of its dir. The entry is
// validated first and a refused one writes nothing; a failed Sync leaves the entry and the table.

import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { repositoryRoot } from "../agentic-config.ts"
import { CannotRun, messageOf, readArgs } from "../cannot-run.ts"
import { appendItem } from "../json-text.ts"
import { type NextStep, stepsEnding } from "../next-step.ts"
import { parseReferences, REFERENCES_FILE, type Reference } from "../references-key.ts"
import { type Step, stepLines } from "../setup-writer.ts"
import { shellLine } from "../shell-line.ts"
import { ROUTER, ROUTER_LINK, setup, source } from "./references-setup.ts"
import { failedLine, heldMessage, type Synced, syncUnderLock } from "./references-sync.ts"

export const summary = "land one Reference: its entry, the Router's table and its clone"

const USAGE = `Usage: dw-sdlc references add [--json] <<'EOF'
{ "dir": "…", "repository": "…", "ref": "…", "only": ["…"], "skip": ["…"], "what": "…", "when": "…" }
EOF

Reads one entry on stdin, a JSON object with the fields of a Reference in ${REFERENCES_FILE}; give it in
a quoted heredoc, so a backtick or a quote in \`what\` needs no escaping. Lands it in one call: the writes of
\`dw-sdlc references setup\`, each only when it would change; the entry appended as the last item of
references in ${REFERENCES_FILE}, in the file's own layout; the Router's table rewritten from the file;
and the Sync of the entry's dir. The entry is checked with the parser of the References key before
anything is written, and the setup's refusals are looked for first: either one is exit 2 and leaves
the tree as it was. A Sync that fails leaves the entry and the table, with no rollback.

One line a file the run wrote or left, then the Sync's line, ending with the next steps, each marked
agent or dev. With --json one document: dir, synced, reason (a failed Sync's), details and next.
details holds entry, the entry as written; files, one { file, outcome, detail? } each; sync, the
Sync's line; changed, the files the run wrote; and whens, the when of every entry the file holds.
next: when no line of the root agent instructions (AGENTS.md, or CLAUDE.md without one) points at
${ROUTER}, the agent's step to propose a row for them from details.whens, to write after a yes; then, once
the Sync succeeded, the dev's git add of the files the run changed, by name.

Exit 0 landed, 1 when the Sync failed, 2 when it cannot run: no entry on stdin, an entry that is not
JSON or that the parser refuses (error names its field), a refused setup step, a bad argument.
Under --json exit 2 prints { error, remedy, performed } on stdout, performed empty.`

type Cli = { help: boolean; json: boolean }

function parseCli(argv: string[]): Cli {
  const { values } = readArgs(
    { args: argv, options: { help: { type: "boolean", short: "h" }, json: { type: "boolean" } } },
    USAGE
  )
  return { help: values.help === true, json: values.json === true }
}

const HEREDOC = "give it in a quoted heredoc: dw-sdlc references add --json <<'EOF' … EOF"

/** The entry as stdin gives it, parsed as JSON. */
function readEntry(): unknown {
  if (process.stdin.isTTY) {
    throw new CannotRun("no entry on stdin", HEREDOC)
  }
  let text: string
  try {
    text = readFileSync(0, "utf8")
  } catch (error) {
    throw new CannotRun(`stdin cannot be read: ${messageOf(error)}`, HEREDOC)
  }
  if (text.trim() === "") {
    throw new CannotRun("no entry on stdin", HEREDOC)
  }
  try {
    return JSON.parse(text)
  } catch (error) {
    throw new CannotRun(
      `the entry is not JSON: ${messageOf(error)}`,
      "fix the entry and call again; nothing was written"
    )
  }
}

/** The entry as the file holds it: its fields in the file's order, `only` and `skip` left out when empty. */
function written({ dir, repository, ref, only, skip, what, when }: Reference): Record<string, unknown> {
  return {
    dir,
    repository,
    ref,
    ...(only.length === 0 ? {} : { only }),
    ...(skip.length === 0 ? {} : { skip }),
    what,
    when
  }
}

/** Looks for what stops the call before any write: the setup's refusals and the parser's, for the entry. */
function validate(root: string, raw: unknown): { entry: Reference; references: Reference[] } {
  const refused = setup(root, true).find((step) => step.outcome === "refused")
  if (refused !== undefined) {
    throw new CannotRun(stepLines([refused], true).join(""), "fix it by hand, then call again; nothing was written")
  }
  const from = source(root)
  if ("problem" in from) {
    throw new CannotRun(from.problem, "fix it by hand, then call again; nothing was written")
  }
  const parsed = parseReferences([...(from.references ?? []).map(written), raw])
  if ("problem" in parsed) {
    throw new CannotRun(
      `${parsed.problem.path}: ${parsed.problem.message}`,
      "fix the entry and call again; nothing was written"
    )
  }
  const entry = parsed.references.at(-1)
  if (entry === undefined) {
    throw new Error("the parser returned no entry")
  }
  const path = join(root, REFERENCES_FILE)
  if (existsSync(path) && appendItem(readFileSync(path, "utf8"), "references", written(entry)) === undefined) {
    throw new CannotRun(
      `${REFERENCES_FILE}: cannot find its references list`,
      "fix it by hand, then call again; nothing was written"
    )
  }
  return { entry, references: parsed.references }
}

/** The steps of the setup's second run laid over its first, a file written by either one written. */
function merged(first: Step[], second: Step[]): Step[] {
  const steps = new Map(first.map((step) => [step.file, step]))
  for (const step of second) {
    const earlier = steps.get(step.file)
    if (earlier === undefined || (earlier.outcome !== "wrote" && step.outcome === "wrote")) {
      steps.set(step.file, step)
    }
  }
  return [...steps.values()]
}

/** Writes the setup's files, appends `entry` to the References file, and rewrites the table; its steps. */
function land(root: string, entry: Reference): Step[] {
  const first = setup(root, false)
  const path = join(root, REFERENCES_FILE)
  const text = appendItem(readFileSync(path, "utf8"), "references", written(entry))
  if (text === undefined) {
    throw new CannotRun(`${REFERENCES_FILE}: cannot find its references list`, "fix it by hand, then call again")
  }
  writeFileSync(path, text)
  // The table reads the file, so it is written once the entry is in.
  const steps = merged(first, setup(root, false))
  const wrote: Step = { file: REFERENCES_FILE, outcome: "wrote", detail: `entry ${entry.dir} added` }
  return steps.map((step) => (step.file === REFERENCES_FILE ? wrote : step))
}

/** Whether a line of the root agent instructions, AGENTS.md or else CLAUDE.md, names the Router. */
function rootPointsAtRouter(root: string): boolean {
  const file = ["AGENTS.md", "CLAUDE.md"].find((name) => existsSync(join(root, name)))
  if (file === undefined) {
    return false
  }
  const routers = [ROUTER, ROUTER_LINK]
  return readFileSync(join(root, file), "utf8")
    .split("\n")
    .some((line) => routers.some((router) => line.includes(router)))
}

/** The line of the Sync of `entry`, or why it failed. */
async function syncEntry(root: string, entry: Reference): Promise<Synced> {
  const seen: Synced[] = []
  try {
    const held = await syncUnderLock(root, [entry], (synced) => {
      seen.push(synced)
    })
    if (held !== undefined) {
      return { dir: entry.dir, reason: heldMessage(held.heldBy, held.seconds) }
    }
  } catch (error) {
    return { dir: entry.dir, reason: messageOf(error) }
  }
  return seen[0] ?? { dir: entry.dir, reason: "the Sync gave no result" }
}

export async function run(argv: string[]): Promise<number> {
  const cli = parseCli(argv)
  if (cli.help) {
    console.log(USAGE)
    return 0
  }

  const root = repositoryRoot(process.cwd())
  const { entry, references } = validate(root, readEntry())
  const files = land(root, entry)
  const synced = await syncEntry(root, entry)

  const landed = "line" in synced
  const changed = files.filter((step) => step.outcome === "wrote").map((step) => step.file)
  const next: NextStep[] = []
  if (!rootPointsAtRouter(root)) {
    next.push({
      by: "agent",
      do: "propose a row for the root agent instructions from details.whens; write it after a yes"
    })
  }
  if (landed) {
    next.push({ by: "dev", run: shellLine(["git", "add", ...changed]) })
  }
  const last = landed ? synced.line : failedLine(synced)

  if (cli.json) {
    const document = {
      dir: entry.dir,
      synced: landed,
      ...(landed ? {} : { reason: synced.reason }),
      details: {
        entry: written(entry),
        files,
        ...(landed ? { sync: synced.line } : {}),
        changed,
        whens: references.map((reference) => reference.when)
      },
      next
    }
    process.stdout.write(`${JSON.stringify(document, null, 2)}\n`)
    if (!landed) {
      console.error(last)
    }
  } else {
    for (const line of stepLines(files, false)) {
      console.log(line)
    }
    const ending = `${last}${stepsEnding(next)}`
    if (landed) {
      console.log(ending)
    } else {
      console.error(ending)
    }
  }
  return landed ? 0 : 1
}
