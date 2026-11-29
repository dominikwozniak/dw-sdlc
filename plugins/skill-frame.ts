// The Skill frame: what every skill says the same way, written once in `plugins/skill-frame.md`. A SKILL.md
// carries the sections it needs between `<!-- skill-frame:start <section>,<section> -->` and
// `<!-- skill-frame:end -->`; run as a script, this writes every block of both plugins from the source.

import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { parseArgs } from "node:util"

/** Something wrong with one block, at the line of its opening marker. */
export type Problem = { line: number; message: string }
/** A skill's text with each block written from its sections, what stays wrong, and the blocks it rewrote. */
export type Rendered = { text: string; problems: Problem[]; rewritten: number }

const MARKER = /^<!-- skill-frame:(start ([^\s>]+)|end) -->$/gm

/** Each `## <section>` of the source, its body trimmed: the text a block copies. */
export function frameSections(source: string): Map<string, string> {
  const sections = new Map<string, string>()
  const parts = source.split(/^## /m).slice(1)
  for (const part of parts) {
    const newline = part.indexOf("\n")
    const name = (newline === -1 ? part : part.slice(0, newline)).trim()
    sections.set(name, newline === -1 ? "" : part.slice(newline + 1).trim())
  }
  return sections
}

function lineAt(text: string, offset: number): number {
  return text.slice(0, offset).split("\n").length
}

/** `text` with each block written from the sections its marker names, and what stays wrong with it. */
export function renderSkill(text: string, sections: Map<string, string>): Rendered {
  const found = [...text.matchAll(MARKER)]
  const problems: Problem[] = []
  const pieces: string[] = []
  let copied = 0
  let rewritten = 0
  for (let index = 0; index < found.length; index++) {
    const open = found[index]
    const close = found[index + 1]
    if (open === undefined) {
      break
    }
    const line = lineAt(text, open.index)
    const names = open[2]
    if (names === undefined || close === undefined || close[2] !== undefined) {
      const message =
        names === undefined
          ? "an end marker closes no block"
          : `the block of ${names} has no end marker before the next block or the end of the file`
      problems.push({ line, message })
      continue
    }
    index++
    const listed = names.split(",")
    const missing = listed.filter((name) => !sections.has(name))
    if (missing.length > 0) {
      problems.push({ line, message: `the block names ${missing.join(", ")}, which the frame lacks` })
      continue
    }
    const body = `\n\n${listed.map((name) => sections.get(name)).join("\n\n")}\n\n`
    const start = open.index + open[0].length
    if (text.slice(start, close.index) !== body) {
      problems.push({ line, message: `the block of ${names} differs from its sections` })
      pieces.push(text.slice(copied, start), body)
      copied = close.index
      rewritten++
    }
  }
  pieces.push(text.slice(copied))
  return { text: pieces.join(""), problems, rewritten }
}

/** Every SKILL.md of every plugin under `plugins/`, as a path from the root. */
function skillFiles(root: string): string[] {
  const plugins = join(root, "plugins")
  return readdirSync(plugins, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(plugins, entry.name, "skills")))
    .flatMap((entry) =>
      readdirSync(join(plugins, entry.name, "skills")).map((name) => `plugins/${entry.name}/skills/${name}/SKILL.md`)
    )
    .filter((path) => existsSync(join(root, path)))
    .toSorted()
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`
}

/** Writes every block from the source; a block it cannot write stops it before any file changes. */
function main(): number {
  const { values } = parseArgs({ options: { root: { type: "string" } } })
  const root = values.root ?? join(import.meta.dirname, "..")
  const sections = frameSections(readFileSync(join(root, "plugins", "skill-frame.md"), "utf8"))
  const rendered = skillFiles(root).map((path) => ({
    path,
    ...renderSkill(readFileSync(join(root, path), "utf8"), sections)
  }))
  // A block written from its sections renders clean, so what a second render finds no write can fix.
  const unwritable = rendered.flatMap(({ path, text }) =>
    renderSkill(text, sections).problems.map(({ line, message }) => `${path}:${line}: ${message}`)
  )
  if (unwritable.length > 0) {
    process.stderr.write(`${unwritable.join("\n")}\n`)
    return 1
  }
  const changed = rendered.filter(({ rewritten }) => rewritten > 0)
  for (const { path, text } of changed) {
    writeFileSync(join(root, path), text)
  }
  const blocks = changed.reduce((sum, { rewritten }) => sum + rewritten, 0)
  process.stdout.write(
    changed.length === 0
      ? "every block matches the frame, so nothing was written\n"
      : `wrote ${plural(blocks, "block")} in ${plural(changed.length, "file")}\n`
  )
  return 0
}

if (import.meta.main) {
  process.exitCode = main()
}
