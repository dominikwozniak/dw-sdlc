// The sdlc-sessions plugin as Claude Code loads it: its manifest depending on sdlc, no copy of the package,
// each skill under its name and who may invoke it, the Skill frame each carries, the one Brief template its
// skills read, and the marketplace listing it beside sdlc, each at its manifest's version.

import assert from "node:assert/strict"
import { readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { describe, it } from "node:test"

import { blockNames } from "../../skill-frame.ts"

const PLUGIN_ROOT = join(import.meta.dirname, "..")
const PLUGINS = join(PLUGIN_ROOT, "..")
const REPO_ROOT = join(PLUGINS, "..")
const SKILLS = ["sdlc-delegate", "sdlc-kickoff", "sdlc-recap", "sdlc-session"]
const BRIEF_TEMPLATE = "templates/brief.md"
/** The skills that write a Brief, each reading the one template rather than a copy of its rules. */
const BRIEF_WRITERS = ["sdlc-delegate", "sdlc-kickoff", "sdlc-recap"]
/** The skills only the dev starts, by typing them. */
const DEV_ONLY = ["sdlc-kickoff"]
/** The sections each skill's one frame block names, those whose rule it uses; only kickoff writes a Next line. */
const FRAME_BLOCKS: Record<string, string[]> = {
  "sdlc-delegate": ["exit-2", "refusal", "words"],
  "sdlc-kickoff": ["invoker", "next", "exit-2", "refusal", "words"],
  "sdlc-recap": ["invoker", "exit-2", "refusal", "words"],
  "sdlc-session": ["exit-2", "words"]
}

type Manifest = { name: string; version: string; dependencies?: unknown; hooks?: unknown }
type Listed = { name: string; source: string; version: string }

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, "utf8"))
}

function manifestOf(plugin: string): Manifest {
  return readJson(join(PLUGINS, plugin, ".claude-plugin", "plugin.json")) as Manifest
}

function frontmatterOf(text: string): string {
  return /^---\n([\s\S]*?)\n---\n/.exec(text)?.[1] ?? ""
}

function skillText(name: string): string {
  return readFileSync(join(PLUGIN_ROOT, "skills", name, "SKILL.md"), "utf8")
}

/** A skill's text without its Skill frame block, the part the skill writes itself. */
function ownText(text: string): string {
  return text.replace(/^<!-- skill-frame:start [\s\S]*?^<!-- skill-frame:end -->$/m, "")
}

describe("the sdlc-sessions plugin", () => {
  const manifest = manifestOf("sdlc-sessions")

  it("depends on sdlc, so a session keeps the guards, and wires no hook of its own", () => {
    assert.equal(manifest.name, "sdlc-sessions")
    assert.deepEqual(manifest.dependencies, ["sdlc"])
    assert.equal(manifest.hooks, undefined)
  })

  it("carries no copy of the dw-sdlc package and no bin: it runs the CLI of sdlc, the one bin on PATH", () => {
    const entries = readdirSync(PLUGIN_ROOT)
    assert.ok(!entries.includes("dw-sdlc"), "a link to the package")
    assert.ok(!entries.includes("bin"), "a bin/")
    assert.ok(statSync(join(PLUGINS, "sdlc", "bin", "dw-sdlc")).isFile(), "sdlc ships bin/dw-sdlc")
  })

  it("ships each skill under its name, named by the rule, and every plugin path a skill runs exists", () => {
    assert.deepEqual(readdirSync(join(PLUGIN_ROOT, "skills")).toSorted(), SKILLS)
    for (const name of SKILLS) {
      assert.match(name, /^sdlc-[a-z]+(?:-[a-z]+)?$/)
      const text = skillText(name)
      assert.match(text, new RegExp(`^---\\nname: ${name}\\n`))
      for (const [, path] of text.matchAll(/\$\{CLAUDE_PLUGIN_ROOT\}\/([\w./-]+)/g)) {
        assert.ok(path !== undefined && statSync(join(PLUGIN_ROOT, path)).isFile(), `${name} runs ${path}`)
      }
    }
  })

  it("lets a Brief reach sdlc-recap, its description limiting the model to /sdlc-recap and a Brief", () => {
    const frontmatter = frontmatterOf(skillText("sdlc-recap"))
    assert.doesNotMatch(frontmatter, /^disable-model-invocation:/m)
    const description = /^description: (.+)$/m.exec(frontmatter)?.[1] ?? ""
    assert.match(description, /Invoke it only when the dev types \/sdlc-recap, or when a Brief tells/)
    assert.match(description, /co dalej\?/)
    assert.doesNotMatch(description, /: /, "a colon and a space end a plain YAML value")
  })

  it("lets the model reach sdlc-delegate on the dev's words, and never in a Worker", () => {
    const frontmatter = frontmatterOf(skillText("sdlc-delegate"))
    assert.doesNotMatch(frontmatter, /^disable-model-invocation:/m)
    const description = /^description: (.+)$/m.exec(frontmatter)?.[1] ?? ""
    assert.match(description, /Invoke it when the dev types \/sdlc-delegate, or asks in their own words/)
    assert.match(
      description,
      /in a repository that has `.ai\/agentic.config.json`, offer it in one line and wait for the dev's go/
    )
    assert.match(description, /A Worker never invokes it/)
    assert.doesNotMatch(description, /: /, "a colon and a space end a plain YAML value")
    assert.doesNotMatch(description, / #/, "a space and a hash start a YAML comment")
  })

  it("lets the model reach sdlc-session on a naming request, on haiku at low effort, in the session itself", () => {
    const frontmatter = frontmatterOf(skillText("sdlc-session"))
    assert.doesNotMatch(frontmatter, /^disable-model-invocation:/m)
    assert.match(frontmatter, /^model: haiku$/m)
    assert.match(frontmatter, /^effort: low$/m)
    assert.doesNotMatch(frontmatter, /^context:/m, "lead must change this session, so no fork")
    const description = /^description: (.+)$/m.exec(frontmatter)?.[1] ?? ""
    assert.match(description, /^Name this herdr session as a Lead or a Worker, or list the live sessions\./)
    assert.match(
      description,
      /Invoke it when the dev types \/sdlc-session, or asks in their own words to name or rename/
    )
    assert.match(description, /"rename this session to lead-x", "this session is the lead"/)
    assert.match(description, /Not for starting Workers, which is \/sdlc-delegate\.$/)
    assert.doesNotMatch(description, /: /, "a colon and a space end a plain YAML value")
    assert.doesNotMatch(description, / #/, "a space and a hash start a YAML comment")
  })

  it("has sdlc-session name only this session through the bin, hold the Lead mode soft and answer orchestrator with Lead", () => {
    const text = skillText("sdlc-session")
    assert.ok(text.includes("dw-sdlc session name <topic> --role lead --json"), "lead names by the bin")
    assert.ok(text.includes("dw-sdlc session name <topic> --role worker --json"), "worker names by the bin")
    assert.ok(text.includes("dw-sdlc session ls"), "ls lists by the bin")
    assert.match(text, /`\/sdlc-session` alone prints this table and nothing else/)
    assert.match(text, /It writes no code and commits nothing/)
    assert.match(text, /offers `\/sdlc-delegate` in one line/)
    assert.match(text, /This is a habit, not a rule: no guard enforces it/)
    assert.match(text, /A label alone makes no Workers this Lead's children/)
    assert.match(text, /"orchestrator" for a Lead: understand it, and answer with Lead/)
    assert.doesNotMatch(text, /printenv|refuse in one line/, "the command refuses, not the skill")
    assert.doesNotMatch(ownText(text), /lead-<|worker-<|\blowercase|\bshorten|1-32|a-z/, "session name builds the name")
    assert.doesNotMatch(text, /hc get/, "session name reads the name herdr holds")
    assert.match(
      text,
      /issue number and a short slug \(`489-session-helper`\), else the branch\s+name, else the topic of this\s+conversation/
    )
  })

  it("has sdlc-delegate point its naming to /sdlc-session lead and keep no session name line", () => {
    const text = skillText("sdlc-delegate")
    assert.doesNotMatch(text, /dw-sdlc session name/, "sdlc-session owns how a Lead is named")
    const naming = text.slice(text.indexOf("## Naming the Lead"))
    assert.match(naming, /Only when the dev, in their own words, asks to name this session or says it is the Lead/)
    assert.match(naming, /`\/sdlc-session lead \[topic\]`/)
    assert.doesNotMatch(naming, /herdr-app|hc label|hc get/)
  })

  it("has sdlc-session choose the topic of a Delegation of several tickets and leave the habits of a made Lead in force", () => {
    const text = skillText("sdlc-session")
    assert.match(text, /For a Delegation of several tickets, take what the tickets share/)
    assert.match(text, /A session that\s+`\/sdlc-delegate` already made a Lead has them in force/)
  })

  it("has each skill carry one Skill frame block of the sections it uses, next only where a Next line ends it", () => {
    for (const name of SKILLS) {
      const text = skillText(name)
      assert.deepEqual(blockNames(text), [FRAME_BLOCKS[name]], `${name} names its sections`)
      if (!FRAME_BLOCKS[name]?.includes("next")) {
        assert.doesNotMatch(ownText(text), /`Next:/, `${name} writes no Next line`)
      }
    }
  })

  it("has no skill bring back a gloss or a rule the frame holds, and sdlc-recap keep its own exit 2 rules, where the Recap goes on", () => {
    const restated = [
      [/the fixed-shape (session report|first message)/, "a Recap's or a Brief's gloss"],
      [/A Lead is a session|a Worker is one that/, "a Lead's or a Worker's gloss"],
      [/the guards, hooks, scripts, config keys and skills/, "a Primitive's gloss"],
      [/the command that\s+removes landed branches/, "the Sweep's gloss"],
      [/stops this skill: show its error and remedy/, "the exit 2 rule"],
      [/When a Brief tells you to deliver the Recap/, "a Brief's bound on the run"]
    ] as const
    for (const name of SKILLS) {
      for (const [pattern, label] of restated) {
        assert.doesNotMatch(ownText(skillText(name)), pattern, `${name} restates ${label}`)
      }
    }
    const recap = ownText(skillText("sdlc-recap"))
    assert.match(recap, /Its exit 2 has a rule\s+of its own, since the Recap goes on/)
    assert.match(recap, /write the rest of the Recap\s+without a close line/)
    assert.match(recap, /When it is `unread`, list none and say in one line that the Sweep could\s+not be read/)
  })

  it("leaves sdlc-kickoff for the dev to invoke, never the model", () => {
    for (const name of DEV_ONLY) {
      const frontmatter = frontmatterOf(skillText(name))
      assert.match(frontmatter, /^disable-model-invocation: true$/m, name)
      const description = /^description: (.+)$/m.exec(frontmatter)?.[1] ?? ""
      assert.ok(description.length > 0, `${name} has a description`)
      assert.doesNotMatch(description, /: /, `${name}: a colon and a space end a plain YAML value`)
    }
  })

  it("has sdlc-kickoff point work this conversation holds at /handoff", () => {
    const description = /^description: (.+)$/m.exec(frontmatterOf(skillText("sdlc-kickoff")))?.[1] ?? ""
    assert.match(description, /^Kick off new work in a session of its own\./)
    assert.match(description, /goes with \/handoff\.$/)
  })

  it("ends sdlc-kickoff in The answer, its ways start, issue and line, and its Next line the word that picks one", () => {
    const text = skillText("sdlc-kickoff")
    const headings = [...text.matchAll(/^## (.+)$/gm)].map((match) => match[1])
    assert.equal(headings.at(-1), "The answer")
    const answer = text.slice(text.lastIndexOf("## The answer"))
    assert.match(answer, /which word picks each way, `start`, `issue` or `line`/)
    assert.doesNotMatch(answer, /when this session cannot start a Lead/, "lead start decides, not the skill")
    assert.match(answer, /an exit 2 hands the dev\s+the first message/)
    assert.match(answer, /When `canStart` is false, offer no Lead/)
    assert.match(
      answer,
      /End with the `Next:` line, its word the one that picks the way you recommended\. The closed list:/
    )
    assert.doesNotMatch(ownText(text), /in a code span as the last line/, "the frame holds the shape of the line")
    assert.doesNotMatch(answer, /called by another skill/, "only the dev invokes it")
  })

  it("has sdlc-kickoff read whether a Lead can start from the dry run, and no config, name rule or start line of its own", () => {
    const text = ownText(skillText("sdlc-kickoff"))
    assert.ok(
      text.includes("dw-sdlc lead start <ticket> --dry-run --json"),
      "the dry run answers canStart and the config"
    )
    assert.match(
      text,
      /Its\s+`next` is the start when `canStart`, else the Worker's start line through `dw-sdlc worker line`/
    )
    assert.doesNotMatch(
      text,
      /dw-sdlc config|git worktree list|Worker's name|lead-<n>|--prompt/,
      "no config, name or line"
    )
    assert.doesNotMatch(text, /The block the template describes/, "worker line builds the line")
  })

  it("has sdlc-delegate follow worker plan as the Ship skill follows pr ship, and keep no queue, timer or limit of its own", () => {
    const text = skillText("sdlc-delegate")
    assert.ok(text.includes("dw-sdlc worker plan <tickets> --json"), "the first call hands the tickets")
    assert.match(text, /on every wake, is the\s+bare `dw-sdlc worker plan --json`/, "every wake calls the plan bare")
    assert.match(text, /Take each next step whose `by` is `agent`, in order; print each `by: "dev"` step/)
    assert.match(text, /- `act`: call the plan again\./)
    assert.match(text, /- `wait`: tell the dev in a few lines what the steps showed, then end your turn/)
    assert.match(text, /- `park`, `done`: stop\./)
    assert.match(text, /After a `worker start` that exits other than 0, start nothing more/)
    assert.match(text, /--timeout 180/, "its one wait is bounded")
    assert.match(text, /Add `--max-workers <n>` only on the dev's word, to raise the three/)
    assert.ok(text.includes("printenv HC_TERMINAL_ID"), "it reads the terminal its Briefs name")
    for (const [pattern, label] of [
      [/## Before anything/, "a check before the plan"],
      [/dw-sdlc worker ls|dw-sdlc config|gh issue view/, "a read the plan makes"],
      [/hc run --bg|wake-<address>|recheckAfter|sleep/, "a timer"],
      [/hc send <address> "[^"]*(have passed|Ship script)/, "a send that wakes a Worker"],
      [/three plus|fewer than three|start what it frees from the queue/, "limit arithmetic or a queue"],
      [/Exit 0: started|Exit 1: started|It refuses outside herdr/, "the --help of worker start"],
      [/git rev-parse|`hc get` shows `role`/, "a check the command makes"]
    ] as const) {
      assert.doesNotMatch(ownText(text), pattern, `sdlc-delegate holds ${label}`)
    }
  })

  it("has sdlc-delegate send a spec that lands as one pull request to implement-spec, and refuse a split that lands as one", () => {
    const text = skillText("sdlc-delegate")
    const hand = text.slice(text.indexOf("## What to hand over"), text.indexOf("## Follow `next`"))
    assert.match(hand, /A spec meant to land as one pull request\*\* belongs to `implement-spec`/)
    assert.match(hand, /the dev runs `\/sdlc-pr-ship <n>` and `\/sdlc-sweep`/)
    assert.match(hand, /refuse the split in one line, say why, and offer\s+the whole to one Worker/)
    assert.match(hand, /hand those paths to\s+the plan as tickets before any file exists/)
    assert.match(hand, /The plan asks for each piece's Brief, with the config in\s+`details`, when the piece starts/)
  })

  it("has sdlc-delegate keep each judgement on the plan's do steps: a Recap read once, a question relayed, no grilling relayed", () => {
    const text = skillText("sdlc-delegate")
    for (const step of [
      "`route by templates/brief.md#model-and-effort`",
      "`write the Brief for <source> to <path>`",
      "`tell the dev what it asks; never answer the dialog`",
      "`tell the dev`",
      "`read the Recap it sent`",
      "`read its screen; a grilling round waits on the dev in its terminal, relay none`",
      "`give the combined Recap from dw-sdlc recap --json`"
    ]) {
      assert.ok(text.includes(step), `the skill judges ${step}`)
    }
    assert.match(text, /A Recap you already read this session is done: skip it/)
    assert.match(text, /relay it to the dev, numbered, with the Worker's recommendation/)
    assert.match(text, /Answer it yourself only\s+when the Brief already holds the answer/)
  })

  it("has sdlc-recap offer a Sweep from `sweep` of its document, in a linked worktree none, and read no config", () => {
    const text = skillText("sdlc-recap")
    assert.ok(text.includes("dw-sdlc recap --json [--pr <n>]"), "it names each pull request it touched")
    assert.doesNotMatch(text, /dw-sdlc sweep|dw-sdlc config|gh pr view/, "the document holds what they would answer")
    assert.match(text, /`sweep` in the document is what a Sweep would remove, counted by `kind`/)
    assert.match(text, /or null in a linked worktree where the Sweep refuses/)
    assert.match(text, /`\/sdlc-sweep`/, "the follow-up names the skill the dev's go runs")
    assert.match(text, /The config the template asks for is\s+`details` of the document/)
    assert.doesNotMatch(text, /\bsonnet\b|\bhigh\b/, "the fallback lives in the CLI")
  })

  it("has sdlc-recap name the form of its verdict line, the Action word and a colon, as worker report reads it", () => {
    const text = skillText("sdlc-recap")
    assert.match(text, /the Action word, a colon, then one sentence/)
    assert.ok(text.includes("`done: #628 is merged.`"), "it gives the form an example")
    assert.match(text, /`dw-sdlc worker report` reads the word\s+before the colon/)
  })

  it("has sdlc-recap name the next session, and start one Lead for it and the worker follow-ups only on the dev's go", () => {
    const text = skillText("sdlc-recap")
    assert.match(
      text,
      /\*\*Next session\.\*\* Write it only when `close\.verdict` is `yes`, or your verdict is `done` or `park`/
    )
    assert.match(text, /`\/sdlc-delegate #<n>` in a new Lead session\./)
    assert.match(text, /"go, but #<m>" starts another/)
    assert.match(text, /Never start it\s+without the dev's go/)
    assert.ok(text.includes('dw-sdlc lead start "#<n>" "#<m>" ... --json'), "go runs lead start")
    assert.doesNotMatch(text, /lead start[^\n]*(--dangerously-skip-permissions|--name|--prompt)/)
    assert.doesNotMatch(text, /lead-<n>|Name rule/, "lead start names the Lead")
    assert.match(
      text,
      /one Lead takes every ticket: the next session's\s+issue first, then the issue each `worker` follow-up was filed as/
    )
    assert.match(text, /a `worker` goes on to the new Lead/)
  })

  it("has sdlc-recap point carrying the work on at /handoff", () => {
    const description = /^description: (.+)$/m.exec(frontmatterOf(skillText("sdlc-recap")))?.[1] ?? ""
    assert.match(description, /Carrying this work on in a fresh session goes with \/handoff\./)
  })

  it("has the combined Recap of sdlc-delegate carry the Sweep follow-up, which the dev's go runs", () => {
    const text = skillText("sdlc-delegate")
    assert.match(text, /carries the Sweep follow-up/)
    assert.match(text, /"go" runs `\/sdlc-sweep`/)
    assert.match(text, /Never remove a Worker's terminal or worktree yourself/)
  })

  it("has the README say the Recap offers the Sweep and the Lead's combined Recap carries it", () => {
    const readme = readFileSync(join(PLUGIN_ROOT, "README.md"), "utf8")
    assert.match(readme, /lists a Sweep as a follow-up `now`/)
    assert.match(readme, /combined\s+Recap carries the Sweep follow-up/)
  })

  it("has every skill that writes a Brief read the one template, which holds the rules they share", () => {
    for (const name of BRIEF_WRITERS) {
      const text = skillText(name)
      assert.ok(text.includes(`\${CLAUDE_PLUGIN_ROOT}/${BRIEF_TEMPLATE}`), `${name} reads the template`)
      assert.doesNotMatch(text, /`opus`/, `${name} leaves the routing of model and effort to the template`)
    }
  })

  it("ships a Brief template with every field, the routing and the new Lead, and no start line, Worker name or config fallback", () => {
    const template = readFileSync(join(PLUGIN_ROOT, BRIEF_TEMPLATE), "utf8")
    const required = [
      "/implement #<n>",
      "Goal:",
      "Source:",
      "You are the Worker: do it yourself, start no other session.",
      "May write:",
      "Must not:",
      "Proof:",
      "Commit before `/code-review`: it reads `HEAD`. Run it at most twice, at no effort above `medium` when it takes one.",
      "/sdlc-pr-ship",
      "deliver it to the Lead the way Report says",
      "Report:",
      "/sdlc-recap",
      "dw-sdlc worker report",
      "Model and effort:",
      "worker.model",
      "worker.effort",
      "`opus`",
      "`xhigh`, `max` or `fable`",
      "`details` of the command the\nskill calls",
      "## The new Lead",
      "dw-sdlc lead start <tickets> --json",
      "--dry-run",
      "`details.canStart`",
      "without `--dangerously-skip-permissions`",
      "hc read <address> --lines 60"
    ]
    for (const piece of required) {
      assert.ok(template.includes(piece), `the template holds ${piece}`)
    }
    const headings = [...template.matchAll(/^## (.+)$/gm)].map((match) => match[1])
    assert.ok(!headings.includes("The start line") && !headings.includes("The Worker's name"), "worker line owns both")
    assert.doesNotMatch(template, /worker-<issue>-<slug>|--effort <effort>|git worktree list/, "no rule of the line")
    assert.doesNotMatch(template, /lead-<n>-<slug>|lead-<slug>|--prompt/, "lead start names the Lead")
    assert.doesNotMatch(template, /\bsonnet\b[^\n]*\bhigh\b[^\n]*\bgithub\b|dw-sdlc config/, "no config fallback")
  })

  it("has the template's new Lead say the command refuses, and name no git rev-parse check", () => {
    const template = readFileSync(join(PLUGIN_ROOT, BRIEF_TEMPLATE), "utf8")
    const section = /^## The new Lead\n[\s\S]*?(?=\n## )/m.exec(template)?.[0] ?? ""
    assert.match(
      section,
      /It refuses outside herdr, in a Worker and\s+in a linked worktree, each exit 2\. To learn that before offering a Lead, run the same line with `--dry-run`/
    )
    assert.match(section, /else the Worker's start line through `dw-sdlc worker line`/)
    assert.doesNotMatch(section, /rev-parse|HC_TERMINAL_ID/, "the command decides, the section names no check")
  })

  it("routes a Brief by its kind from the nine-row table, risk alone setting xhigh and haiku out of it", () => {
    const template = readFileSync(join(PLUGIN_ROOT, BRIEF_TEMPLATE), "utf8")
    const section = /^## Model and effort\n[\s\S]*?(?=\n## )/m.exec(template)?.[0] ?? ""
    const rows = [
      [/\| mechanical, its proof a command[^|]+\| `sonnet` +\| `medium` +\|/, "mechanical"],
      [
        /\| a clear spec with an existing pattern to copy +\| `worker\.model` +\| `worker\.effort` +\|/,
        "a pattern to copy"
      ],
      [/\| a clear spec: [^|]+\| `worker\.model` +\| `worker\.effort` +\|/, "a clear spec"],
      [/\| read-only, across many files or repositories, no decisions +\| `opus` +\| `medium` +\|/, "read-only"],
      [/\| unclear code, or a bug whose cause is unknown +\| `opus` +\| `high` +\|/, "unclear code"],
      [/\| it needs decisions: its source leaves a question open +\| `opus` +\| `medium` +\|/, "decisions"],
      [/\| it needs a grilling: [^|]+\| `opus` +\| `medium` +\|/, "a grilling"],
      [
        /\| risk: credentials or a write token, payments, user data no one can restore +\| `opus` +\| `xhigh` +\|/,
        "risk"
      ],
      [/\| the dev named a model or an effort +\| as they said +\| as they said +\|/, "the dev's word"]
    ] as const
    for (const [pattern, label] of rows) {
      assert.match(section, pattern, `the table has the ${label} row`)
    }
    assert.equal(section.match(/^\| /gm)?.length, 11, "a header, its rule and nine rows")
    assert.doesNotMatch(section, /\| `haiku`/, "haiku is not in the table")
    assert.match(section, /The one exception is the risk row, which sets `xhigh` itself/)
    assert.match(section, /The reason of the decisions row quotes the open question/)
    assert.match(section, /A preference the app can ask for\s+again, or data it rebuilds, is no risk/)
    assert.match(section, /The Lead itself is never routed/)
  })

  it("lets the dev name a model and an effort for one ticket, which the Lead shows in its plan", () => {
    const template = readFileSync(join(PLUGIN_ROOT, BRIEF_TEMPLATE), "utf8")
    assert.match(template, /`#<n>:<model>\/<effort>` applies to that ticket alone/)
    assert.ok(template.includes("`/sdlc-delegate #12 #13:opus/medium`"))
    assert.match(template, /A model or an effort written with no ticket applies to every Worker/)
    assert.ok(template.includes('`"#<n>:fable/xhigh"` sets'), "the new Lead's tickets carry the form")
    const delegate = skillText("sdlc-delegate")
    assert.match(delegate, /argument-hint: "\[#issue\[:model\/effort\] \.\.\./)
    assert.match(delegate, /its model and\s+effort with the row that chose them/, "the plan table shows both")
    assert.match(delegate, /Route each Worker by its own ticket's kind/)
    const recap = skillText("sdlc-recap")
    assert.match(recap, /stays in the one Lead, after that\s+ticket: `"#<m>:fable"`/)
  })

  it("leaves the new Lead's name to `lead start`: no skill and no template holds a rule for it", () => {
    const template = readFileSync(join(PLUGIN_ROOT, BRIEF_TEMPLATE), "utf8")
    assert.match(template, /The command names the Lead from the first ticket and sends `\/sdlc-delegate <tickets>`/)
    assert.match(template, /Add `--name <name>` only for a name in the dev's words/)
    for (const [label, text] of [
      ["the template", template],
      ["sdlc-recap", skillText("sdlc-recap")],
      ["sdlc-kickoff", skillText("sdlc-kickoff")]
    ] as const) {
      assert.doesNotMatch(
        text,
        /lead-<n>-<slug>|lead-<slug>|lead-release-tag-links|Name rule/,
        `${label} holds no name rule`
      )
    }
  })

  it("routes work with open questions for the dev to a Brief that grills the dev before any code", () => {
    const template = readFileSync(join(PLUGIN_ROOT, BRIEF_TEMPLATE), "utf8")
    assert.match(template, /\| it needs a grilling: [^|]+\| `opus` +\| `medium` +\|/, "the routing has a grilling row")
    assert.ok(template.includes('"needs a grilling"'), "the reason names the row")
    assert.match(template, /- \*\*A grilling\.\*\* .*\[A grilling\]\(#a-grilling\)/, "the form points at the section")
    const section = /^## A grilling\n[\s\S]*?(?=\n## )/m.exec(template)?.[0] ?? ""
    assert.ok(
      section.includes(
        "`decide the open questions alone: before any code, grill the dev in this terminal with /grill-with-docs"
      ),
      "Must not opens with the grilling"
    )
    assert.match(section, /names\s+`\/grilling`, and with neither, no skill/, "a session without the skill")
    assert.ok(section.includes("`every decision of the grilling carried out`"), "Proof holds every decision")
    assert.ok(
      section.includes("`The grilling itself is with the dev in this terminal, not through the Lead.`"),
      "a Lead relays no grilling"
    )
    assert.ok(section.includes("`## Open questions, for the grilling`"), "a filed follow-up carries its questions")
    assert.match(
      section,
      /Work that needs a grilling and may land as several pull requests, as the\s+source or the dev says, gets no Brief/
    )
    assert.match(section, /cuts it into tickets with `\/to-tickets`/)
    assert.match(section, /A Recap lists such work as an `issue` follow-up/)
    assert.match(section, /Work already cut, as an issue with open sub-issues, is no such work/)
    assert.match(template, /all it stops on goes to the Lead, except a round of a grilling/)
  })

  it("has kickoff write no Brief for a grilling that may cut the work, the Lead point the dev at a grilling Worker once, and the Recap file it as an issue", () => {
    const kickoff = skillText("sdlc-kickoff")
    assert.match(kickoff, /Work that needs a grilling and may land as several pull requests gets no Brief/)
    assert.match(kickoff, /- work that needs a grilling and may land as several pull requests: no line\./)
    const delegate = skillText("sdlc-delegate")
    assert.match(delegate, /For each Worker whose Brief grills the dev, say it grills them in its own terminal/)
    assert.match(delegate, /relay none of its rounds/)
    const recap = skillText("sdlc-recap")
    assert.match(recap, /may land as several pull requests is always `issue`/)
    assert.match(recap, /its body holds its open questions and no Brief/)
    const readme = readFileSync(join(PLUGIN_ROOT, "README.md"), "utf8")
    assert.match(readme, /Work that needs a grilling/)
  })

  it("has the Ship line name both skills and leave the rules of the body to /sdlc-pr-open", () => {
    const template = readFileSync(join(PLUGIN_ROOT, BRIEF_TEMPLATE), "utf8")
    const ship = /^Ship: .+$/m.exec(template)?.[0] ?? ""
    assert.ok(ship.includes("open the pull request with `/sdlc-pr-open`"), "it opens with /sdlc-pr-open")
    assert.ok(ship.includes("carry it through `/sdlc-pr-ship`"), "it carries on with /sdlc-pr-ship")
    assert.ok(ship.includes("`pr.merge` in the config decides"), "it leaves the end to pr.merge")
    for (const rule of ["states what changes", "template", "Closes"]) {
      assert.ok(!ship.includes(rule), `the Ship line states no rule of the body: ${rule}`)
    }
    assert.ok(!ship.includes("'"), "the start line quotes the whole Brief in single quotes")
    const note = /- \*\*Ship\.\*\*[\s\S]*?(?=\n- \*\*)/.exec(template)?.[0] ?? ""
    assert.ok(!note.includes("Closes"), "the note speaks of no Closes sentence")
  })

  it("has the Report lines of a Brief leave the wait to the Worker, a Lead told in one wait line, and name no Review before /sdlc-pr-ship", () => {
    const template = readFileSync(join(PLUGIN_ROOT, BRIEF_TEMPLATE), "utf8")
    const withLead =
      /^\s+- `end with \/sdlc-recap, write it to a file and deliver it to the Lead.+`$/m.exec(template)?.[0] ?? ""
    assert.ok(withLead.includes("--recap <file>."), "the Recap goes to the Lead")
    assert.match(
      withLead,
      /A wait from \/sdlc-pr-ship is no end: deliver the Lead one line the same way, opening with wait: and saying what it waits on and that you wake yourself, with no recheckAfter; then run its --wait call yourself, in the background, and end your turn; its exit wakes you\.`$/
    )
    assert.ok(!withLead.includes("'"), "the start line quotes the whole Brief in single quotes")
    const withoutLead = /^\s+- `when the work is done, end with \/sdlc-recap and stop\..+`$/m.exec(template)?.[0] ?? ""
    assert.match(
      withoutLead,
      /A wait from \/sdlc-pr-ship is no end: tell the dev what it waits on, run its --wait call yourself, in the background, and end your turn; its exit wakes you\.`$/
    )
    assert.doesNotMatch(
      template,
      /deliver its reason|recheckAfter seconds|the Lead wakes you|next message from the dev resumes/,
      "no wait goes to the Lead"
    )
    assert.doesNotMatch(template, /Review/, "no Review comes before /sdlc-pr-ship")
  })

  it("is listed beside sdlc, each at its manifest's version", () => {
    const { plugins } = readJson(join(REPO_ROOT, ".claude-plugin", "marketplace.json")) as { plugins: Listed[] }
    const listed = plugins.map(({ name, source, version }) => [name, source, version])
    assert.deepEqual(listed, [
      ["sdlc", "./plugins/sdlc", manifestOf("sdlc").version],
      ["sdlc-sessions", "./plugins/sdlc-sessions", manifest.version]
    ])
  })
})
