// What `dw-sdlc pr review` decides from the change alone: the lines each file changes, the Review level the
// change earns, the lenses that level runs, and the earlier review a re-check reads from. Nothing here
// calls git or gh; the command hands it their output.

export const LEVELS = ["light", "standard", "deep"] as const
export type Level = (typeof LEVELS)[number]

/** The lenses a review spawns, each a fresh subagent with its brief from the skill. */
export type Lens = "light" | "correctness" | "canon" | "reviewer" | "second-pass" | "recheck"

/** The head's changed lines of each file, as `[from, to]` pairs. */
export type Ranges = Map<string, [number, number][]>

/** One changed file: its lines added and removed, and the head's lines it changes, as `12-20,40`. */
export type ChangedFile = { path: string; added: number; removed: number; ranges: string }

/** The lines a change may reach under `light`, lockfiles left out. */
export const LIGHT_LINES = 100

const LOCKFILES = new Set([
  "pnpm-lock.yaml",
  "package-lock.json",
  "yarn.lock",
  "bun.lock",
  "bun.lockb",
  "Gemfile.lock",
  "Cargo.lock",
  "poetry.lock",
  "uv.lock",
  "go.sum"
])

/** Where a small wrong change does damage that is hard to undo: CI, a hook, a schema, a migration. */
const RISKY: { test: (path: string) => boolean; what: string }[] = [
  { test: (path) => path.startsWith(".github/workflows/"), what: "a workflow" },
  { test: (path) => /(?:^|\/)hooks\//.test(path), what: "a hook" },
  { test: (path) => path.endsWith(".schema.json"), what: "a schema" },
  { test: (path) => /(?:^|\/)(?:db\/migrate|migrations)\//.test(path), what: "a migration" }
]

/** The marker a posted review carries in its body, naming the head the review read. */
export const MARKER = /<!-- dw-sdlc:review reviewed=([0-9a-f]{40}) -->/

export function markerOf(sha: string): string {
  return `<!-- dw-sdlc:review reviewed=${sha} -->`
}

export function isLockfile(path: string): boolean {
  return LOCKFILES.has(path.split("/").at(-1) ?? path)
}

/** The files a lens reads: lockfiles left out, as the level count leaves them. */
export function withoutLockfiles(files: ChangedFile[]): ChangedFile[] {
  return files.filter(({ path }) => !isLockfile(path))
}

/** The changed lines a level is judged on: every file's added and removed lines, lockfiles left out. */
export function linesOf(files: ChangedFile[]): number {
  return withoutLockfiles(files).reduce((sum, { added, removed }) => sum + added + removed, 0)
}

/**
 * The level `auto` picks and why: `standard` past {@link LIGHT_LINES} lines or on a file where a small
 * mistake is hard to undo, else `light`. `deep` is the dev's word alone.
 */
export function autoLevel(files: ChangedFile[]): { level: Level; reason: string } {
  const lines = linesOf(files)
  const risky = RISKY.flatMap(({ test, what }) => {
    const hit = files.find(({ path }) => test(path))
    return hit === undefined ? [] : [`${what} (${hit.path})`]
  })
  if (risky.length > 0) {
    return { level: "standard", reason: `auto: ${lines} lines, touches ${risky.join(", ")}` }
  }
  return lines > LIGHT_LINES
    ? { level: "standard", reason: `auto: ${lines} lines, past ${LIGHT_LINES}` }
    : { level: "light", reason: `auto: ${lines} lines` }
}

/**
 * The lenses a full review runs at `level`. The reviewer the config names runs from `standard` up; one the
 * dev names in the call runs at every level.
 */
export function lensesOf(level: Level, reviewer: "config" | "named" | null): Lens[] {
  const withReviewer: Lens[] = reviewer === null ? [] : ["reviewer"]
  if (level === "light") {
    return reviewer === "named" ? ["light", "reviewer"] : ["light"]
  }
  const secondPass: Lens[] = level === "deep" ? ["second-pass"] : []
  return ["correctness", "canon", ...withReviewer, ...secondPass]
}

/** The head line ranges of `git diff -U0`'s hunk headers, per file, as `{ path: [[from, to], …] }`. */
export function headRanges(diff: string): Ranges {
  const ranges: Ranges = new Map()
  let path: string | undefined
  for (const line of diff.split("\n")) {
    if (line.startsWith("+++ ")) {
      const target = line.slice(4)
      path = target === "/dev/null" ? undefined : target.replace(/^b\//, "")
      if (path !== undefined && !ranges.has(path)) {
        ranges.set(path, [])
      }
      continue
    }
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/.exec(line)
    if (hunk === null || path === undefined) {
      continue
    }
    const start = Number(hunk[1])
    const count = hunk[2] === undefined ? 1 : Number(hunk[2])
    if (count > 0) {
      ranges.get(path)?.push([start, start + count - 1])
    }
  }
  return ranges
}

/** `[[12, 20], [40, 40]]` as `12-20,40`. */
export function rangesText(ranges: [number, number][]): string {
  return ranges.map(([from, to]) => (from === to ? String(from) : `${from}-${to}`)).join(",")
}

/** Whether `line` of `path` is a line of the head the change adds or changes. */
export function onChangedLine(ranges: Ranges, path: string, line: number): boolean {
  return (ranges.get(path) ?? []).some(([from, to]) => line >= from && line <= to)
}

/**
 * The changed files of `git diff --numstat --no-renames` with their ranges from `git diff -U0`. A binary file
 * counts no lines.
 */
export function changedFiles(numstat: string, ranges: Ranges): ChangedFile[] {
  return numstat
    .split("\n")
    .filter(Boolean)
    .map((row) => {
      const [added = "-", removed = "-", ...rest] = row.split("\t")
      const path = rest.join("\t")
      return {
        path,
        added: added === "-" ? 0 : Number(added),
        removed: removed === "-" ? 0 : Number(removed),
        ranges: rangesText(ranges.get(path) ?? [])
      }
    })
}

/** The last review this command posted, from the reviews' bodies in order: the head it read and its body; null for none. */
export function lastReviewed(bodies: string[]): { sha: string; body: string } | null {
  for (const body of bodies.toReversed()) {
    const sha = MARKER.exec(body)?.[1]
    if (sha !== undefined) {
      return { sha, body }
    }
  }
  return null
}
