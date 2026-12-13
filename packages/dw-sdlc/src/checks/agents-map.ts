// `agents-map`: the agent map stays a map. Within its budget, naming the Gate command, routing to the
// Primitives catalogue, every path its Task Router points at existing, `CLAUDE.md` a link to it so
// Claude Code reads it, and the skills directory, its lock and its links in step.

import {
  existsSync,
  globSync,
  lstatSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  statSync
} from "node:fs"
import { isAbsolute, join, normalize, relative, sep } from "node:path"

import type { Gate } from "../agentic-config.ts"
import { CannotRun, messageOf } from "../cannot-run.ts"
import { asked } from "../git.ts"
import { codeSpans, tableRows } from "../markdown.ts"
import { type Check, type Finding, optionsOf } from "./check.ts"
import { overBudget } from "./markdown-budget.ts"
import { catalogueFile } from "./primitives.ts"

export type AgentsMapOptions = { file: string; maxBytes: number; workspaceSkills: string[] }

const ROUTER = "Task Router"
export const AGENTS_SKILLS = ".agents/skills"
export const CLAUDE_SKILLS = ".claude/skills"
export const LOCK = "skills-lock.json"
/** The file Claude Code reads at the repository root, in place of `AGENTS.md`. */
const CLAUDE_MD = "CLAUDE.md"

const REMEDIES = {
  missing: "write it, or point gate.checks.agents-map.file at the map",
  budget: `cut it, or move a topic into a doc a ${ROUTER} row points at`,
  command: "name it where the map lists the commands",
  noCommand: "set gate.command in the agentic config, or give package.json a check script",
  catalogue: "add a row that sends an agent to the catalogue",
  route: "fix the path or drop it from the row",
  unlocked: "add it through the skills CLI, or remove the directory",
  unheld: "restore the skill, or drop it from the lock",
  lock: "fix it, or write it again through the skills CLI",
  stray: `remove it, or move the skill into ${AGENTS_SKILLS}`,
  unmatched: `remove it, move the skill into ${AGENTS_SKILLS}, or add a gate.checks.agents-map.workspaceSkills glob that matches its target`,
  dangles: "point it at a skill that exists, or remove it",
  outside: "point it at a skill inside the repository, or remove it"
}

/** A code span that names a path: no spaces, and a slash or a file extension; `*` makes it a glob. */
function isPath(span: string): boolean {
  return /^[\w.*/-]+$/.test(span) && (span.includes("/") || /\.\w+$/.test(span))
}

function exists(root: string, path: string): boolean {
  return path.includes("*") ? globSync(path, { cwd: root }).length > 0 : existsSync(join(root, path))
}

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

/** The rows of the Task Router in `text`, each its line and the paths it points at; none when it has no such table. */
export function routes(text: string): { line: number; paths: string[] }[] {
  // The first column says when a row applies; the others say what to read.
  return tableRows(text, ROUTER).map(({ cells, line }) => ({
    line,
    paths: codeSpans(cells.slice(1).join(" ")).filter(isPath)
  }))
}

/** The budget, the Gate command, the row to the catalogue and every path the Task Router points at. */
function judgeMap(root: string, { file, ...budget }: AgentsMapOptions, text: string, gate: Gate): Finding[] {
  const findings: Finding[] = overBudget(text, budget).map((message) => ({ file, message, remedy: REMEDIES.budget }))

  if (gate.command === undefined) {
    findings.push({ message: "the Gate has no command for the map to name", remedy: REMEDIES.noCommand })
  } else if (!new RegExp(`(^|[^\\w-])${escape(gate.command)}($|[^\\w-])`, "m").test(text)) {
    const message = `does not name the Gate command ${JSON.stringify(gate.command)}`
    findings.push({ file, message, remedy: REMEDIES.command })
  }

  const rows = routes(text)
  const catalogue = catalogueFile(gate.checks)
  if (existsSync(join(root, catalogue)) && !rows.some(({ paths }) => paths.includes(catalogue))) {
    const message = `no ${ROUTER} row points at ${catalogue}`
    findings.push({ file, message, remedy: REMEDIES.catalogue })
  }
  for (const { line, paths } of rows) {
    for (const missing of paths.filter((path) => !exists(root, path))) {
      const message = `the ${ROUTER} points at ${JSON.stringify(missing)}, which does not exist`
      findings.push({ file, line, message, remedy: REMEDIES.route })
    }
  }
  return findings
}

/**
 * `CLAUDE.md` a link to the map by its path from the root, so the link holds in every clone; nothing
 * when the map is `CLAUDE.md` itself.
 */
function judgeLink(root: string, map: string): Finding[] {
  if (normalize(map) === CLAUDE_MD) {
    return []
  }
  const path = join(root, CLAUDE_MD)
  const command = `ln -s ${map} ${CLAUDE_MD}`
  const stat = lstatSync(path, { throwIfNoEntry: false })
  if (stat === undefined) {
    return [{ file: CLAUDE_MD, message: "does not exist", remedy: `link it to the map: ${command}` }]
  }
  if (!stat.isSymbolicLink()) {
    const message = `is a file of its own, not a link to ${map}`
    return [{ file: CLAUDE_MD, message, remedy: `move what it holds into ${map}, remove it, then ${command}` }]
  }
  const target = readlinkSync(path)
  if (normalize(target) !== normalize(map)) {
    const message = `links to ${JSON.stringify(target)}, not to ${map}`
    return [{ file: CLAUDE_MD, message, remedy: `remove it, then ${command}` }]
  }
  return []
}

/**
 * The entries of `dir`, sorted, without those git ignores: a skill a dependency links belongs to the
 * dependency, not to the repository. Outside a repository nothing is ignored.
 */
function owned(root: string, dir: string): string[] {
  const names = readdirSync(join(root, dir)).toSorted()
  const paths = names.map((name) => `${dir}/${name}`)
  const out = asked(root, ["check-ignore", "-z", "--stdin"], {
    input: paths.map((path) => `${path}\0`).join(""),
    raw: true
  })
  const ignored = new Set(out?.split("\0").filter(Boolean))
  return names.filter((name) => !ignored.has(`${dir}/${name}`))
}

/**
 * The names of the directories in `dir`, sorted, empty when there is no `dir`: those the repository
 * owns, or with `ignored` also those git ignores, which a skills sync writes and the lock records.
 */
export function directories(root: string, dir: string, ignored = false): string[] {
  if (!existsSync(join(root, dir))) {
    return []
  }
  const names = ignored ? readdirSync(join(root, dir)).toSorted() : owned(root, dir)
  return names.filter((name) => statSync(join(root, dir, name), { throwIfNoEntry: false })?.isDirectory() === true)
}

/** The skills `skills-lock.json` pins, or why it cannot be read. */
export function lockedSkills(root: string): string[] | { problem: string } {
  let lock: unknown
  try {
    lock = JSON.parse(readFileSync(join(root, LOCK), "utf8"))
  } catch (error) {
    return { problem: `not JSON: ${messageOf(error)}` }
  }
  if (typeof lock !== "object" || lock === null || !("skills" in lock)) {
    return { problem: "it has no skills object" }
  }
  const { skills } = lock
  if (typeof skills !== "object" || skills === null || Array.isArray(skills)) {
    return { problem: "it has no skills object" }
  }
  return Object.keys(skills).toSorted()
}

/** What an entry of `.claude/skills` is: a link to a workspace package's skill, or why it is not one. */
type Entry = "workspace" | "not a link" | "dangles" | "outside" | "unmatched"

/** Reads the entries of `.claude/skills` against the directories the `workspaceSkills` globs match. */
function entryReader(root: string, globs: string[]): (name: string) => Entry {
  const real = realpathSync(root)
  const targets = new Set(
    globSync(globs, { cwd: root })
      .map((path) => join(root, path))
      .filter((path) => statSync(path, { throwIfNoEntry: false })?.isDirectory() === true)
      .map((path) => realpathSync(path))
  )
  return (name) => {
    const path = join(root, CLAUDE_SKILLS, name)
    if (!lstatSync(path).isSymbolicLink()) {
      return "not a link"
    }
    let target: string
    try {
      target = realpathSync(path)
    } catch {
      return "dangles"
    }
    const inside = relative(real, target)
    if (inside === ".." || inside.startsWith(`..${sep}`) || isAbsolute(inside)) {
      return "outside"
    }
    return targets.has(target) ? "workspace" : "unmatched"
  }
}

/** The failure of an entry of `.claude/skills` that `.agents/skills` does not hold; none for a workspace skill. */
function judgeStray(root: string, name: string, entry: Entry): Finding[] {
  const file = `${CLAUDE_SKILLS}/${name}`
  const stray = `${AGENTS_SKILLS} holds no skill ${JSON.stringify(name)}`
  const target = (): string => JSON.stringify(readlinkSync(join(root, file)))
  switch (entry) {
    case "workspace":
      return []
    case "not a link":
      return [{ file, message: stray, remedy: REMEDIES.stray }]
    case "unmatched":
      return [{ file, message: `${stray}, and no workspaceSkills glob matches its target`, remedy: REMEDIES.unmatched }]
    case "dangles":
      return [{ file, message: `links to ${target()}, which does not exist`, remedy: REMEDIES.dangles }]
    case "outside":
      return [{ file, message: `links to ${target()}, outside the repository`, remedy: REMEDIES.outside }]
  }
}

/**
 * The skills directory, `.agents/skills` or else `.claude/skills`, against the lock where there is one,
 * and `.agents/skills` against the links `.claude/skills` holds to it where there are both; a link to
 * a directory a `workspaceSkills` glob matches needs neither a skill there nor a lock entry.
 */
function judgeSkills(root: string, globs: string[]): Finding[] {
  const dir = existsSync(join(root, AGENTS_SKILLS)) ? AGENTS_SKILLS : CLAUDE_SKILLS
  const entryOf = entryReader(root, globs)
  const kept = (name: string): boolean => dir === AGENTS_SKILLS || entryOf(name) !== "workspace"
  const skills = directories(root, dir).filter(kept)
  // A lock entry counts as held by any directory on disk, ignored or not.
  const held = directories(root, dir, true).filter(kept)
  const findings: Finding[] = []

  if (existsSync(join(root, LOCK))) {
    const locked = lockedSkills(root)
    if ("problem" in locked) {
      findings.push({ file: LOCK, message: `not a skills lock: ${locked.problem}`, remedy: REMEDIES.lock })
    } else {
      for (const skill of skills.filter((name) => !locked.includes(name))) {
        const message = `skill ${JSON.stringify(skill)} is not in ${LOCK}`
        findings.push({ file: `${dir}/${skill}`, message, remedy: REMEDIES.unlocked })
      }
      for (const skill of locked.filter((name) => !held.includes(name))) {
        const message = `locks skill ${JSON.stringify(skill)}, which ${dir} does not hold`
        findings.push({ file: LOCK, message, remedy: REMEDIES.unheld })
      }
    }
  }

  if (dir === AGENTS_SKILLS && existsSync(join(root, CLAUDE_SKILLS))) {
    // The `.gitignore` beside the links holds the rules that skip them; it is not a skill.
    const entries = owned(root, CLAUDE_SKILLS).filter((name) => name !== ".gitignore")
    for (const skill of skills) {
      const file = `${CLAUDE_SKILLS}/${skill}`
      const remedy = `link it to ../../${AGENTS_SKILLS}/${skill}`
      if (!entries.includes(skill)) {
        findings.push({ file, message: `skill ${JSON.stringify(skill)} has no link here`, remedy })
      } else if (!linksTo(join(root, file), join(root, AGENTS_SKILLS, skill))) {
        findings.push({ file, message: `is not a link to ${AGENTS_SKILLS}/${skill}`, remedy })
      }
    }
    for (const name of entries.filter((entry) => !skills.includes(entry))) {
      findings.push(...judgeStray(root, name, entryOf(name)))
    }
  }
  return findings
}

/** Whether `link` is a symbolic link that resolves to `target`. */
function linksTo(link: string, target: string): boolean {
  if (!lstatSync(link).isSymbolicLink()) {
    return false
  }
  try {
    return realpathSync(link) === realpathSync(target)
  } catch {
    return false
  }
}

/** The text of the map at `file`; throws `CannotRun` when it does not exist. */
export function readMap(root: string, file: string): string {
  const path = join(root, file)
  if (!existsSync(path)) {
    throw new CannotRun("the map does not exist", REMEDIES.missing, { file })
  }
  return readFileSync(path, "utf8")
}

function run(root: string, options: AgentsMapOptions, gate: Gate): Finding[] {
  return [
    ...judgeMap(root, options, readMap(root, options.file), gate),
    ...judgeLink(root, options.file),
    ...judgeSkills(root, options.workspaceSkills)
  ]
}

export const agentsMap: Check<AgentsMapOptions> = {
  name: "agents-map",
  defaults: { file: "AGENTS.md", maxBytes: 10240, workspaceSkills: [] },
  run
}

/** The agent map a resolved `gate.checks` points at: the `agents-map` Check's file, on or off. */
export function mapFile(checks: Record<string, unknown>): string {
  return (optionsOf(agentsMap, checks["agents-map"]) ?? agentsMap.defaults).file
}
