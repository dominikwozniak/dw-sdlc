// What `dw-sdlc references inspect` counts in a tree: the part's siblings, the files per directory, and the
// README and licence files at the root and at each path the clone would hold. It counts and reads, and
// leaves every judgement to the agent.

import type { TreeFile } from "./references-scout.ts"

/** A directory with the files it holds at any depth. */
export type Counted = { path: string; files: number }
/** A directory counted, with its share of the whole tree in percent. */
export type DirCount = Counted & { share: number }
/** The files of the whole tree, and per directory of what the clone would hold. */
export type Counts = { files: number; dirs: DirCount[] }
export type Readme = { file: string; text: string; truncated: boolean }
export type Licence = { file: string; covers: string; text: string }

const README_LINES = 100
const LICENCE_LINES = 12
/** A directory holding this share of its scope's files is counted one level deeper too. */
const LARGE = 0.25

const README = /^readme(?:\.[\w-]+)?$/i
const LICENCE = /^(?:licen[cs]e|copying|unlicense)(?:[.-][\w.-]+)?$/i

/** The files under the directory `dir`, `""` for the root, which ends in `/` otherwise. */
function under(files: TreeFile[], dir: string): TreeFile[] {
  return files.filter(({ path }) => path.startsWith(dir))
}

/** Every directory of the tree, each ending in `/`. */
function directories(files: TreeFile[]): Set<string> {
  const dirs = new Set<string>()
  for (const { path } of files) {
    const segments = path.split("/").slice(0, -1)
    segments.forEach((_, index) => dirs.add(`${segments.slice(0, index + 1).join("/")}/`))
  }
  return dirs
}

/** Whether the tree holds the directory `dir`, which ends in `/`. */
export function holds(files: TreeFile[], dir: string): boolean {
  return files.some(({ path }) => path.startsWith(dir))
}

/** Each other directory named like the last segment of `part`, outside it and not around it, with its count. */
export function siblings(files: TreeFile[], part: string): Counted[] {
  const name = part.split("/").at(-2)
  return [...directories(files)]
    .filter((dir) => dir.split("/").at(-2) === name && dir !== part)
    .filter((dir) => !dir.startsWith(part) && !part.startsWith(dir))
    .toSorted()
    .map((path) => ({ path, files: under(files, path).length }))
}

/** The directories directly inside `dir`, each with its count, the largest first. */
function children(files: TreeFile[], dir: string): Counted[] {
  const tally = new Map<string, number>()
  for (const { path } of under(files, dir)) {
    const rest = path.slice(dir.length).split("/")
    if (rest.length > 1) {
      const child = `${dir}${rest[0] ?? ""}/`
      tally.set(child, (tally.get(child) ?? 0) + 1)
    }
  }
  return [...tally]
    .map(([path, count]) => ({ path, files: count }))
    .toSorted((a, b) => b.files - a.files || a.path.localeCompare(b.path))
}

/**
 * The files per directory inside each of `scopes`, or the whole tree for none: each directory at the top
 * of its scope, and one level deeper in one that holds a large share of its scope.
 */
export function counts(files: TreeFile[], scopes: string[]): Counts {
  const share = (count: number): number => Math.round((count / files.length) * 1000) / 10
  const dirs: DirCount[] = []
  for (const scope of scopes.length === 0 ? [""] : scopes) {
    const total = under(files, scope).length
    for (const child of children(files, scope)) {
      dirs.push({ ...child, share: share(child.files) })
      if (child.files >= total * LARGE) {
        dirs.push(...children(files, child.path).map((deeper) => ({ ...deeper, share: share(deeper.files) })))
      }
    }
  }
  return { files: files.length, dirs }
}

/** The first `count` lines of `text`, and whether it held more. */
function head(text: string, count: number): { text: string; truncated: boolean } {
  const lines = text.replace(/\n$/, "").split("\n")
  return { text: lines.slice(0, count).join("\n").trimEnd(), truncated: lines.length > count }
}

/** The files directly inside `dir` whose name matches `pattern`. */
function named(files: TreeFile[], dir: string, pattern: RegExp): TreeFile[] {
  return files.filter(({ path }) => {
    const rest = path.slice(dir.length)
    return path.startsWith(dir) && !rest.includes("/") && pattern.test(rest)
  })
}

/** The README and the licence files at the root and directly inside each of `paths`, their first lines read. */
export function readmesAndLicences(
  files: TreeFile[],
  paths: string[],
  read: (files: TreeFile[]) => Map<string, string>
): { readmes: Readme[]; licences: Licence[] } {
  const dirs = ["", ...paths]
  const readmes = dirs.flatMap((dir) => {
    const found = named(files, dir, README).toSorted(
      (a, b) => Number(!a.path.endsWith("README.md")) - Number(!b.path.endsWith("README.md"))
    )
    return found.slice(0, 1)
  })
  const licences = dirs.flatMap((dir) => named(files, dir, LICENCE).map((file) => ({ file, covers: dir || "/" })))
  const texts = read([...readmes, ...licences.map(({ file }) => file)])
  return {
    readmes: readmes.map(({ path }) => ({ file: path, ...head(texts.get(path) ?? "", README_LINES) })),
    licences: licences.map(({ file, covers }) => ({
      file: file.path,
      covers,
      text: head(texts.get(file.path) ?? "", LICENCE_LINES).text
    }))
  }
}
