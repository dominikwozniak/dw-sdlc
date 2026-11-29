// The ref `dw-sdlc references inspect` proposes, and why: the folder link's or the default branch's head,
// unless this repository depends on a package the inspected one publishes. An exact pin, direct or through
// the default catalog, gives the tag template the Sync fills from the pin; a range, the installed version's tag.

import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"

import { messageOf } from "./cannot-run.ts"
import { isObject } from "./json-text.ts"
import { EXACT_VERSION, type Pins, readPins } from "./pins.ts"
import type { TreeFile } from "./references-scout.ts"

/** The ref for the entry, the tag to read the tree at when it is not the first ref, and why. */
export type ResolvedRef = { ref: string; tag?: string; why: string }

/** The ref first read: the link's, or the default branch's, with what says so. */
export type FirstRef = { ref: string; why: string; fromLink: boolean }

/** Reads the text of tree files, by path. */
export type Reader = (files: TreeFile[]) => Map<string, string>

/** The JSON object in `text`, or undefined. */
function objectOf(text: string | undefined): Record<string, unknown> | undefined {
  if (text === undefined) {
    return undefined
  }
  try {
    const value: unknown = JSON.parse(text)
    return isObject(value) ? value : undefined
  } catch {
    return undefined
  }
}

/** The `packages:` globs of a pnpm-workspace.yaml's text. */
export function workspaceGlobs(yaml: string): string[] {
  const lines = yaml.split(/\r?\n/)
  const start = lines.findIndex((line) => /^packages:\s*(?:#.*)?$/.test(line))
  if (start === -1) {
    return []
  }
  const globs: string[] = []
  for (const line of lines.slice(start + 1)) {
    if (line.trim() === "" || line.trim().startsWith("#")) {
      continue
    }
    const item = /^\s+-\s+(["']?)([^"'#]+?)\1\s*(?:#.*)?$/.exec(line)
    if (item === null) {
      break
    }
    globs.push(item[2] ?? "")
  }
  return globs
}

/** The `workspaces` globs of a package.json: a list, or the `packages` of an object. */
function manifestGlobs(manifest: Record<string, unknown> | undefined): string[] {
  const value = manifest?.workspaces
  const list = isObject(value) ? value.packages : value
  return Array.isArray(list) ? list.filter((glob): glob is string => typeof glob === "string") : []
}

/** A workspace glob as a pattern over a package's directory: `*` within one segment, `**` across them. */
function globPattern(glob: string): RegExp {
  const body = glob
    .replace(/^\.\//, "")
    .replace(/\/+$/, "")
    .split(/(\*\*|\*)/)
    .map((part) => (part === "**" ? ".*" : part === "*" ? "[^/]*" : part.replaceAll(/[.+?^${}()|[\]\\]/g, "\\$&")))
    .join("")
  return new RegExp(`^${body}$`)
}

/** The names of the Node packages the tree publishes: its root package.json's, then its workspace packages'. */
export function publishedNames(files: TreeFile[], read: Reader): string[] {
  const top = files.filter(({ path }) => path === "package.json" || path === "pnpm-workspace.yaml")
  const texts = read(top)
  const root = objectOf(texts.get("package.json"))
  const yaml = texts.get("pnpm-workspace.yaml")
  const globs = [...manifestGlobs(root), ...(yaml === undefined ? [] : workspaceGlobs(yaml))]
  const kept = globs.filter((glob) => !glob.startsWith("!")).map(globPattern)
  const dropped = globs.filter((glob) => glob.startsWith("!")).map((glob) => globPattern(glob.slice(1)))
  const packages = files.filter(({ path }) => {
    const dir = path.endsWith("/package.json") ? path.slice(0, -"/package.json".length) : undefined
    return (
      dir !== undefined &&
      !dir.split("/").includes("node_modules") &&
      kept.some((pattern) => pattern.test(dir)) &&
      !dropped.some((pattern) => pattern.test(dir))
    )
  })
  const manifests = read(packages)
  return [root, ...packages.map(({ path }) => objectOf(manifests.get(path)))]
    .map((manifest) => manifest?.name)
    .filter((name): name is string => typeof name === "string" && name !== "")
}

/** The tag a release of `name` at `version` carries: `v1.2.3`, `1.2.3` or `name@1.2.3`. */
function tagFor(name: string, version: string, tags: string[]): string | undefined {
  return [`v${version}`, version, `${name}@${version}`].find((tag) => tags.includes(tag))
}

/** The version of `name` installed under this repository's node_modules. */
function installed(root: string, name: string): string | undefined {
  const path = join(root, "node_modules", name, "package.json")
  const version = existsSync(path) ? objectOf(readFileSync(path, "utf8"))?.version : undefined
  return typeof version === "string" ? version : undefined
}

/** Whether this repository's package.json names the default catalog for `name`, as pnpm reads it. */
function throughCatalog(root: string, name: string): boolean {
  const manifest = objectOf(readFileSync(join(root, "package.json"), "utf8"))
  return ["dependencies", "devDependencies"].some((key) => {
    const section = manifest?.[key]
    const pin = isObject(section) ? section[name] : undefined
    return pin === "catalog:" || pin === "catalog:default"
  })
}

/**
 * The ref of the repository whose tree at `first` holds `files`, for this repository at `root`: `first`
 * unless a dependency pins a release with a tag, each case said in `why`.
 */
export function resolveRef(
  root: string,
  first: FirstRef,
  files: TreeFile[],
  tags: string[],
  read: Reader
): ResolvedRef {
  const stay = (reason: string): ResolvedRef => ({ ref: first.ref, why: `${first.why}; ${reason}` })
  if (!existsSync(join(root, "package.json"))) {
    return stay("this repository has no package.json, so no dependency pins a release")
  }
  let pins: Pins
  try {
    pins = readPins(root)
  } catch (error) {
    return stay(`${messageOf(error)}, so no pin was read`)
  }
  const names = publishedNames(files, read)
  if (names.length === 0) {
    return stay("the repository publishes no Node package")
  }
  const name = names.find((published) => pins[published] !== undefined)
  const pin = name === undefined ? undefined : pins[name]
  if (name === undefined || pin === undefined) {
    return stay(
      names.length === 1
        ? `package.json does not depend on ${names[0] ?? ""}, the package it publishes`
        : `package.json depends on none of the ${names.length} packages it publishes`
    )
  }
  const instead = first.fromLink ? `, in place of the link's ${first.ref}` : ""
  if (EXACT_VERSION.test(pin)) {
    const tag = tagFor(name, pin, tags)
    if (tag === undefined) {
      return stay(`package.json pins ${name} at ${pin}, and no tag names that version`)
    }
    const template = `${tag.slice(0, -pin.length)}{${name}}`
    const how = throughCatalog(root, name) ? "through the default catalog " : ""
    return {
      ref: template,
      tag,
      why: `package.json pins ${name} ${how}at ${pin} exactly: tag ${tag}, as ${template}, which the Sync fills from the pin${instead}`
    }
  }
  const version = installed(root, name)
  if (version === undefined) {
    return stay(`package.json depends on ${name} at ${pin}, and node_modules holds no ${name}`)
  }
  const tag = tagFor(name, version, tags)
  if (tag === undefined) {
    return stay(`package.json depends on ${name} at ${pin}, installed at ${version}, and no tag names that version`)
  }
  return {
    ref: tag,
    tag,
    why: `package.json depends on ${name} at ${pin}: the installed ${version} is tag ${tag}${instead}`
  }
}
