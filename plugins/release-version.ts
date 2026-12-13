// Run after `changeset version`: bumps the `sdlc` plugin by the level the package moved from `HEAD`, since
// the plugin carries the package and `claude plugin update` refreshes only on a new plugin version
// (docs/contributing/releasing.md).

import { execFileSync } from "node:child_process"
import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { parseArgs } from "node:util"

type Level = "major" | "minor" | "patch"
type Version = [number, number, number]

const PACKAGE = "packages/dw-sdlc/package.json"
const MANIFEST = "plugins/sdlc/.claude-plugin/plugin.json"
const MARKETPLACE = ".claude-plugin/marketplace.json"
const PLUGIN = "sdlc"

function parseVersion(text: string): Version {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(text)
  if (match === null) {
    throw new Error(`"${text}" is not a version of the shape x.y.z`)
  }
  return [Number(match[1]), Number(match[2]), Number(match[3])]
}

/** The level that moved `from` to `to`, or null when `to` is not ahead of it. */
export function bumpLevel(from: string, to: string): Level | null {
  const [a, b] = [parseVersion(from), parseVersion(to)]
  const steps: [Level, number, number][] = [
    ["major", a[0], b[0]],
    ["minor", a[1], b[1]],
    ["patch", a[2], b[2]]
  ]
  const moved = steps.find(([, before, after]) => before !== after)
  return moved !== undefined && moved[2] > moved[1] ? moved[0] : null
}

/** `version` raised by `level`, the parts after it reset to 0. */
export function bump(version: string, level: Level): string {
  const [major, minor, patch] = parseVersion(version)
  if (level === "major") {
    return `${major + 1}.0.0`
  }
  if (level === "minor") {
    return `${major}.${minor + 1}.0`
  }
  return `${major}.${minor}.${patch + 1}`
}

function versionOf(json: string, where: string): string {
  const parsed: unknown = JSON.parse(json)
  if (typeof parsed === "object" && parsed !== null && "version" in parsed && typeof parsed.version === "string") {
    return parsed.version
  }
  throw new Error(`${where} has no string "version"`)
}

/** The marketplace's entry for the plugin, by name. */
function marketplaceVersion(json: string): string {
  const parsed: unknown = JSON.parse(json)
  const plugins = typeof parsed === "object" && parsed !== null && "plugins" in parsed ? parsed.plugins : null
  const entry = Array.isArray(plugins)
    ? plugins.find(
        (plugin: unknown) => typeof plugin === "object" && plugin !== null && "name" in plugin && plugin.name === PLUGIN
      )
    : undefined
  return versionOf(JSON.stringify(entry ?? {}), `the "${PLUGIN}" entry of ${MARKETPLACE}`)
}

/** `text` with the first `"version": "<from>"` at or after `start` set to `to`, the rest left as written. */
function replaceVersion(text: string, start: number, from: string, to: string): string {
  const pattern = new RegExp(`("version"\\s*:\\s*")${from.replaceAll(".", "\\.")}(")`, "g")
  pattern.lastIndex = start
  const match = pattern.exec(text)
  if (match === null) {
    throw new Error(`no "version": "${from}" to replace`)
  }
  return `${text.slice(0, match.index)}${match[1]}${to}${match[2]}${text.slice(match.index + match[0].length)}`
}

/** Bumps the plugin by the package's level; returns the line to print. */
export function releasePlugin(root: string): string {
  const read = (path: string): string => readFileSync(join(root, path), "utf8")
  const before = versionOf(
    execFileSync("git", ["show", `HEAD:${PACKAGE}`], { cwd: root, encoding: "utf8" }),
    `${PACKAGE} at HEAD`
  )
  const after = versionOf(read(PACKAGE), PACKAGE)
  const level = bumpLevel(before, after)
  if (level === null) {
    return `${PACKAGE} stays at ${after}, so the ${PLUGIN} plugin keeps its version\n`
  }

  const manifest = read(MANIFEST)
  const marketplace = read(MARKETPLACE)
  const current = versionOf(manifest, MANIFEST)
  const listed = marketplaceVersion(marketplace)
  if (listed !== current) {
    throw new Error(`${MANIFEST} is at ${current} and ${MARKETPLACE} lists ${PLUGIN} at ${listed}`)
  }
  const next = bump(current, level)
  const entry = marketplace.search(new RegExp(`"name"\\s*:\\s*"${PLUGIN}"`))
  const written = {
    manifest: replaceVersion(manifest, 0, current, next),
    marketplace: replaceVersion(marketplace, entry, current, next)
  }
  // The edit is textual, to keep each file as the formatter wrote it; parsing it back proves it hit the right key.
  if (versionOf(written.manifest, MANIFEST) !== next || marketplaceVersion(written.marketplace) !== next) {
    throw new Error(`the bump to ${next} missed the version of ${MANIFEST} or of the "${PLUGIN}" entry`)
  }
  writeFileSync(join(root, MANIFEST), written.manifest)
  writeFileSync(join(root, MARKETPLACE), written.marketplace)
  return `${PACKAGE} ${before} → ${after} (${level}), so the ${PLUGIN} plugin ${current} → ${next}\n`
}

function main(): number {
  const { values } = parseArgs({ options: { root: { type: "string" } } })
  try {
    process.stdout.write(releasePlugin(values.root ?? join(import.meta.dirname, "..")))
    return 0
  } catch (error) {
    process.stderr.write(`release-version: ${error instanceof Error ? error.message : String(error)}\n`)
    return 1
  }
}

if (import.meta.main) {
  process.exitCode = main()
}
