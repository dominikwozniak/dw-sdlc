// `named-skills`: every skill the agent docs name is installed, so a doc never sends an agent to a skill
// the repository lacks. A reference is a code span that is a slash and a skill name alone, such as
// `/triage`, outside a fenced block; a plugin's `/plugin:skill` is left out.

import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"

import { inlineCodeSpans } from "../markdown.ts"
import { AGENTS_SKILLS, CLAUDE_SKILLS, directories, LOCK, lockedSkills } from "./agents-map.ts"
import type { Check, Finding } from "./check.ts"
import { matching, treeFiles } from "./tree.ts"

export type NamedSkillsOptions = { files: string[]; exempt: string[] }

const REMEDIES = {
  missing: "install it through the skills CLI, or add it to gate.checks.named-skills.exempt",
  lock: "fix it, or write it again through the skills CLI"
}
const REFERENCE = /^\/([a-z0-9]+(?:-[a-z0-9]+)*)$/

/** The skills the repository installs: the lock's entries and the directories of both skills directories, ignored or not. */
function installed(root: string): { skills: Set<string>; findings: Finding[] } {
  const skills = new Set([...directories(root, AGENTS_SKILLS, true), ...directories(root, CLAUDE_SKILLS, true)])
  if (!existsSync(join(root, LOCK))) {
    return { skills, findings: [] }
  }
  const locked = lockedSkills(root)
  if ("problem" in locked) {
    return {
      skills,
      findings: [{ file: LOCK, message: `not a skills lock: ${locked.problem}`, remedy: REMEDIES.lock }]
    }
  }
  return { skills: new Set([...skills, ...locked]), findings: [] }
}

function run(root: string, { files, exempt }: NamedSkillsOptions): Finding[] {
  const docs = matching(root, treeFiles(root), files)
  if (docs.length === 0) {
    return []
  }
  const { skills, findings } = installed(root)
  for (const file of docs) {
    const seen = new Set<string>()
    for (const { span, line } of inlineCodeSpans(readFileSync(join(root, file), "utf8"))) {
      const name = REFERENCE.exec(span)?.[1]
      if (name === undefined || skills.has(name) || exempt.includes(name) || seen.has(name)) {
        continue
      }
      seen.add(name)
      const message = `names skill ${JSON.stringify(name)}, which is not installed`
      findings.push({ file, line, message, remedy: REMEDIES.missing })
    }
  }
  return findings
}

export const namedSkills: Check<NamedSkillsOptions> = {
  name: "named-skills",
  defaults: {
    files: ["docs/agents/issue-tracker.md", "docs/agents/triage-labels.md", "docs/agents/domain.md"],
    exempt: []
  },
  run
}
