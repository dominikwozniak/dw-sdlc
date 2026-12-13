// The `named-skills` Check through `dw-sdlc gate`, on a throwaway repository whose agent docs name
// skills as `/name` code spans: the exit code and each failure line word for word.

import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { lines, repo, runBin } from "../harness.ts"

const CONFIG = ".ai/agentic.config.json"
const REMEDY = "install it through the skills CLI, or add it to gate.checks.named-skills.exempt"

/** A Gate run over a repository holding `files`, the Check on with `setting`. */
function judge(files: Record<string, string | object>, setting: unknown = true) {
  const root = repo({ files: { [CONFIG]: { version: 1, gate: { checks: { "named-skills": setting } } }, ...files } })
  return runBin(["gate"], root)
}

describe("the named-skills Check", () => {
  it("passes a skill the lock records, one each skills directory holds, an ignored one and what is no skill reference", () => {
    const run = judge({
      "skills-lock.json": { version: 1, skills: { triage: {} } },
      ".agents/skills/wayfinder/SKILL.md": "# wayfinder\n",
      ".claude/skills/domain-modeling/SKILL.md": "# domain-modeling\n",
      ".gitignore": ".agents/skills/synced/\n",
      ".agents/skills/synced/SKILL.md": "# synced\n",
      "docs/agents/issue-tracker.md": [
        "Used by `/triage` and `/wayfinder`; `/triage` reads this flag.",
        "Run `gh issue view` with `needs-triage`; `/sdlc:sdlc-pr-ship` is a plugin skill.",
        "```",
        "`/fenced`",
        "```",
        ""
      ].join("\n"),
      "docs/agents/domain.md": "The `/domain-modeling` skill, reached via `/synced`, creates `docs/adr/`.\n",
      "docs/agents/ui.md": "A launch goes to `/onboarding`.\n"
    })
    assert.equal(run.status, 0, run.stdout)
    assert.deepEqual(lines(run.stdout), ["gate: check named-skills — pass", "gate: green — 0 steps, 1 check"])
  })

  it("fails each reference to a skill nothing installs, with its line and the remedy", () => {
    const run = judge({
      "skills-lock.json": { version: 1, skills: { tdd: {} } },
      "docs/agents/issue-tracker.md": "# Issue tracker\n\nUsed by `/wayfinder`.\n",
      "docs/agents/domain.md": "Note it for `/domain-modeling`, or `/domain-modeling` again.\n"
    })
    assert.equal(run.status, 1, run.stdout)
    const out = lines(run.stdout)
    assert.ok(
      out.includes(
        `docs/agents/issue-tracker.md:3: named-skills: names skill "wayfinder", which is not installed — ${REMEDY}`
      ),
      run.stdout
    )
    const domain = out.filter((line) =>
      line.startsWith('docs/agents/domain.md:1: named-skills: names skill "domain-modeling"')
    )
    assert.equal(domain.length, 1, run.stdout)
  })

  it("fails a reference with no skills-lock.json and no skills directory", () => {
    const run = judge({ "docs/agents/triage-labels.md": "The `/triage` skill applies these.\n" })
    assert.equal(run.status, 1, run.stdout)
    assert.ok(
      lines(run.stdout).some((line) =>
        line.startsWith('docs/agents/triage-labels.md:1: named-skills: names skill "triage"')
      )
    )
  })

  it("reads the files and leaves out the exempt names its options give", () => {
    const files = {
      "docs/agents/workflow.md": "Start Workers with `/sdlc-delegate`, then `/to-spec`.\n",
      "docs/agents/issue-tracker.md": "Used by `/wayfinder`.\n"
    }
    const run = judge(files, { files: ["docs/agents/workflow.md"], exempt: ["sdlc-delegate"] })
    assert.equal(run.status, 1, run.stdout)
    const out = lines(run.stdout).filter((line) => line.includes("named-skills: names"))
    assert.deepEqual(out, [
      `docs/agents/workflow.md:1: named-skills: names skill "to-spec", which is not installed — ${REMEDY}`
    ])
  })
})
