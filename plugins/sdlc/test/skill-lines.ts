// What holds a `dw-sdlc` line of a SKILL.md or the Brief template to the bin's own parser: fill its
// placeholders, spawn the bin `sdlc` ships with `--help`. A subcommand answers `--help` before any `gh` call or
// write, so a probe needs no network and changes nothing.

import { spawnSync } from "node:child_process"
import { join } from "node:path"

export type BinLine = { line: number; text: string; words: string[] }
type ProbeResult = { status: number; stderr: string }

/** What a placeholder stands for. A name not listed here stands for `x`. */
const FILLERS: Record<string, string> = { n: "1", head: "a".repeat(40) }

/** The bare `dw-sdlc` the plugin's `bin/` puts on the Bash tool's PATH: opening a code span or a line, indented or
 * not, or after the `with` of a Brief's sentence, so prose that names the package never counts. */
const BIN_LINE = /(?:^[ \t]*|`|\bwith )dw-sdlc ([^`\n]*)/gm

/** The long form, `node "…/dw-sdlc/src/cli.ts"`, which a skill must not run. */
const LONG_LINE = /node\s+"?[^\s"`]*dw-sdlc\/src\/cli\.ts/g

/** The bin `sdlc` ships, the one every skill of both plugins runs. */
const BIN = join(import.meta.dirname, "..", "bin", "dw-sdlc")

/** The words of a line, a double-quoted word kept whole and unquoted. */
function wordsOf(args: string): string[] {
  return [...args.matchAll(/"([^"]*)"|\S+/g)].map(([word, quoted]) => quoted ?? word)
}

/** An optional placeholder, `[<n>]`, dropped; a required one, `<n>`, filled. A bracketed flag, `[--merge]`, is
 * unwrapped, so its name is probed. */
function fillPlaceholders(args: string): string {
  return args
    .replaceAll(/\[<[\w-]+>\]/g, "")
    .replaceAll(/\[(-[^\]]*)\]/g, "$1")
    .replaceAll(/<([\w-]+)>/g, (_, name: string) => FILLERS[name] ?? "x")
}

/** Every bin line the text names, with the line it stands on and the words it passes the bin. */
export function binLines(text: string): BinLine[] {
  return [...text.matchAll(BIN_LINE)].map((match) => {
    const args = (match[1] ?? "").split(/\. /)[0] ?? ""
    return {
      line: text.slice(0, match.index).split("\n").length,
      text: args.trim(),
      words: wordsOf(fillPlaceholders(args))
    }
  })
}

/** Spawns the bin `sdlc` ships with the line's words and `--help`. */
function probe({ words }: BinLine): ProbeResult {
  const result = spawnSync(BIN, [...words, "--help"], { encoding: "utf8" })
  if (result.error !== undefined) {
    throw result.error
  }
  return { status: result.status ?? -1, stderr: result.stderr }
}

/** One message per long `node … cli.ts` line the text still runs, naming the file and the line. */
export function longLines(path: string, text: string): string[] {
  return [...text.matchAll(LONG_LINE)].map(
    (match) =>
      `${path}:${text.slice(0, match.index).split("\n").length} runs the long \`node … cli.ts\` form, not bare \`dw-sdlc\``
  )
}

/** One message per line that runs the long form or fails the probe, naming the file and the line it stands on. */
export function violations(path: string, text: string): string[] {
  const failed = binLines(text).flatMap((line) => {
    const { status, stderr } = probe(line)
    return status === 0
      ? []
      : [`${path}:${line.line} \`${line.text}\` exits ${status}: ${stderr.trim().split("\n")[0]}`]
  })
  return [...longLines(path, text), ...failed]
}
