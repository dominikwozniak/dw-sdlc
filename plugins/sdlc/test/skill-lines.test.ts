// Every bare `dw-sdlc` line a SKILL.md of any plugin and the Brief template run, held to the parser of the bin
// `sdlc` ships, so a renamed subcommand or flag fails the Gate instead of a live session. A flag outside a
// `dw-sdlc` command line stays unchecked, and a long `node … cli.ts` line fails.

import assert from "node:assert/strict"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join, relative } from "node:path"
import { describe, it } from "node:test"

import { binLines, longLines, violations } from "./skill-lines.ts"

const PLUGINS = join(import.meta.dirname, "..", "..")
const REPO_ROOT = join(PLUGINS, "..")
const BRIEF_TEMPLATE = join(PLUGINS, "sdlc-sessions", "templates", "brief.md")

/** Every SKILL.md of every plugin under `plugins/`. */
function skills(): string[] {
  return readdirSync(PLUGINS)
    .toSorted()
    .flatMap((plugin) => {
      const dir = join(PLUGINS, plugin, "skills")
      return existsSync(dir)
        ? readdirSync(dir)
            .toSorted()
            .map((name) => join(dir, name, "SKILL.md"))
        : []
    })
}

describe("the bin lines of a skill", () => {
  it("are read from a code block and from a sentence, the placeholders filled", () => {
    const text = [
      "Run it:",
      "",
      "```bash",
      "dw-sdlc pr ship [<n>] --json",
      "```",
      "",
      "Then `dw-sdlc pr ship <n> --head <head> --to <dir>`; it exits 2."
    ].join("\n")
    assert.deepEqual(binLines(text), [
      { line: 4, text: "pr ship [<n>] --json", words: ["pr", "ship", "--json"] },
      {
        line: 7,
        text: "pr ship <n> --head <head> --to <dir>",
        words: ["pr", "ship", "1", "--head", "a".repeat(40), "--to", "x"]
      }
    ])
  })

  it("are read in a line of the bare `dw-sdlc` of the plugin's bin, and never in prose about the package", () => {
    const text = [
      "```bash",
      "dw-sdlc pr ship [<n>] [--merge] [--without-ci] --json",
      "```",
      "",
      "The `dw-sdlc` package runs `dw-sdlc pr ship <n> --wait --json` in the background; dw-sdlc ships it."
    ].join("\n")
    assert.deepEqual(
      binLines(text).map(({ line, words }) => ({ line, words })),
      [
        { line: 2, words: ["pr", "ship", "--merge", "--without-ci", "--json"] },
        { line: 5, words: ["pr", "ship", "1", "--wait", "--json"] }
      ]
    )
  })

  it("leave a flag named only in prose unchecked, and probe a bracketed flag", () => {
    const text = [
      "Add `--merge` or `--bogus` only when the dev asked.",
      "`dw-sdlc pr ship [<n>] [--merge] --json`"
    ].join("\n")
    assert.deepEqual(
      binLines(text).map(({ words }) => words),
      [["pr", "ship", "--merge", "--json"]]
    )
  })

  it("fail the probe, naming the skill and the line, when a skill names a subcommand or a flag the bin does not parse", () => {
    for (const args of ["pr ship --jsn", "pr shpi <n>", "pr ship <n> --sha <head>", "pr reviewed <n>", "nope"]) {
      const text = `Run:\n\n\`dw-sdlc ${args}\``
      const [message, ...rest] = violations("skills/sdlc-x/SKILL.md", text)
      assert.deepEqual(rest, [], args)
      assert.ok(message?.startsWith(`skills/sdlc-x/SKILL.md:3 \`${args}\` exits 2`), `${args}: ${message}`)
    }
  })

  it("fail the probe when `--json` is renamed in the text of a real skill", () => {
    const path = join(PLUGINS, "sdlc-sessions", "skills", "sdlc-recap", "SKILL.md")
    const text = readFileSync(path, "utf8")
    const renamed = text.replaceAll("--json", "--jsn")
    assert.notEqual(renamed, text, "the skill names --json in a code span")
    const [message] = violations(relative(REPO_ROOT, path), renamed)
    assert.match(
      message ?? "",
      /^plugins\/sdlc-sessions\/skills\/sdlc-recap\/SKILL\.md:\d+ `recap --jsn \[--pr <n>\]` exits 2/
    )
  })

  it("reach the session subcommands from the sdlc-session skill and the naming of sdlc-delegate", () => {
    const sessions = join(PLUGINS, "sdlc-sessions", "skills")
    const lines = (name: string): string[] =>
      binLines(readFileSync(join(sessions, name, "SKILL.md"), "utf8")).map(({ text }) => text)
    assert.deepEqual(lines("sdlc-session"), [
      "session name <topic> --role lead --json",
      "session name <topic> --role worker --json",
      "session ls"
    ])
    assert.ok(lines("sdlc-delegate").includes("session name lead-<topic> --role lead --json"))
  })

  it("reach the Report line of the Brief template, a command in the middle of a sentence", () => {
    const lines = binLines(readFileSync(BRIEF_TEMPLATE, "utf8")).map(({ text }) => text)
    assert.ok(lines.includes("worker report --to <terminal> --recap <file>"), lines.join("\n"))
  })

  it("fail when a skill or the Brief template runs the long `node … cli.ts` form", () => {
    for (const line of [
      'node "${CLAUDE_PLUGIN_ROOT}/dw-sdlc/src/cli.ts" pr ship --json',
      'Run `node "<path>/dw-sdlc/src/cli.ts"`, since a Worker may lack `dw-sdlc`.'
    ]) {
      const [message, ...rest] = longLines("skills/sdlc-x/SKILL.md", `Run:\n\n${line}`)
      assert.deepEqual(rest, [], line)
      assert.ok(message?.startsWith("skills/sdlc-x/SKILL.md:3 runs the long"), `${line}: ${message}`)
    }
    assert.deepEqual(longLines("skills/sdlc-x/SKILL.md", "Run `dw-sdlc pr ship --json` from the plugin's bin."), [])
  })

  it("pass the probe in every SKILL.md of every plugin and in the Brief template", () => {
    const failures: string[] = []
    let probed = 0
    for (const path of [...skills(), BRIEF_TEMPLATE]) {
      const text = readFileSync(path, "utf8")
      probed += binLines(text).length
      failures.push(...violations(relative(REPO_ROOT, path), text))
    }
    assert.ok(probed > 0, "a skill runs the bin")
    assert.deepEqual(failures, [])
  })
})
