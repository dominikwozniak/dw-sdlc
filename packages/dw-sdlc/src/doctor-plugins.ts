// The doctor's lines on the plugins: `sdlc` installed and enabled, the package it links against the one the
// repository pins, the `dw-sdlc` that comes first on PATH, and the optional `sdlc-sessions`.

import { join } from "node:path"

import type { Check, Probe } from "./commands/doctor.ts"
import { isObject } from "./json-text.ts"
import { EXACT_VERSION, parseCatalog, parsePins } from "./pins.ts"

/** The marketplace Claude Code registers this repository under, the plugin in it, and the package the plugin links to. */
const MARKETPLACE = "dw-sdlc"
const PLUGIN = "sdlc"
const PLUGIN_ID = `${PLUGIN}@${MARKETPLACE}`
/** The plugin of the session helpers: optional, and it runs the CLI of `sdlc`. */
const SESSIONS = "sdlc-sessions"
const SESSIONS_ID = `${SESSIONS}@${MARKETPLACE}`
const PACKAGE = "dw-sdlc"

/** The JSON `text` holds, whatever its kind: `claude plugin list --json` prints an array. */
export function parseJson(text: string | undefined): unknown {
  if (text === undefined) {
    return undefined
  }
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

/** The checkout a directory marketplace runs the plugin from, or undefined for a snapshot. */
function liveCheckout(probe: Probe, claude: string): string | undefined {
  const known = parseJson(probe.read(join(claude, "plugins", "known_marketplaces.json")))
  const entry = isObject(known) && isObject(known[MARKETPLACE]) ? known[MARKETPLACE] : undefined
  const source = entry !== undefined && isObject(entry.source) ? entry.source : undefined
  return source?.source === "directory" && typeof source.path === "string" ? source.path : undefined
}

function pluginOrigin(probe: Probe, claude: string, installPath: string): string {
  const checkout = liveCheckout(probe, claude)
  if (checkout !== undefined) {
    return `runs live from ${checkout}/plugins/${PLUGIN}; a change there is in the next session`
  }
  return `installed at ${installPath}; a change reaches it through claude plugin update`
}

/** What `claude plugin list --json` prints, one object a plugin, or undefined when it does not answer. */
function listedPlugins(probe: Probe): Record<string, unknown>[] | undefined {
  const { status, stdout } = probe.run("claude", ["plugin", "list", "--json"])
  const list: unknown = status === 0 ? parseJson(stdout) : undefined
  return Array.isArray(list) ? list.filter(isObject) : undefined
}

/** The directory the `sdlc` plugin runs from on this machine: the checkout of a directory marketplace, else the installed snapshot. */
export function runningPluginRoot(probe: Probe, claude: string): string | undefined {
  const checkout = liveCheckout(probe, claude)
  if (checkout !== undefined) {
    return join(checkout, "plugins", PLUGIN)
  }
  const entry = listedPlugins(probe)?.find((item) => item.id === PLUGIN_ID)
  return entry !== undefined && typeof entry.installPath === "string" ? entry.installPath : undefined
}

export function checkPlugin(probe: Probe, claude: string): Check {
  const list = listedPlugins(probe)
  if (list === undefined) {
    return {
      name: "plugin",
      level: "FAIL",
      detail: "claude plugin list did not answer",
      remedy: "install Claude Code, so that claude is on PATH"
    }
  }
  const entry = list.find((item) => item.id === PLUGIN_ID)
  if (entry === undefined) {
    return {
      name: "plugin",
      level: "FAIL",
      detail: `${PLUGIN_ID} is not installed`,
      remedy: `claude plugin marketplace add dominikwozniak/dw-sdlc --sparse .claude-plugin plugins packages && claude plugin install ${PLUGIN_ID} --scope user`
    }
  }
  const version = typeof entry.version === "string" ? entry.version : "?"
  const installPath = typeof entry.installPath === "string" ? entry.installPath : "?"
  if (entry.enabled !== true) {
    return {
      name: "plugin",
      level: "FAIL",
      detail: `${version} installed but disabled, so no guard runs`,
      remedy: `claude plugin enable ${PLUGIN_ID}`
    }
  }
  return {
    name: "plugin",
    level: "PASS",
    detail: `${version} enabled; ${pluginOrigin(probe, claude, installPath)}`
  }
}

/** The `version` of the package.json in `dir`, or undefined when there is none. */
function manifestVersion(probe: Probe, dir: string): string | undefined {
  const manifest = parseJson(probe.read(join(dir, "package.json")))
  return isObject(manifest) && typeof manifest.version === "string" ? manifest.version : undefined
}

/** Whether the plugin's hooks and skills run the dw-sdlc the repository pins, the one its Gate runs. */
export function checkPackage(probe: Probe, claude: string, root: string | undefined): Check {
  const name = "package"
  const manifest = root === undefined ? undefined : probe.read(join(root, "package.json"))
  if (root === undefined || manifest === undefined) {
    return { name, level: "INFO", detail: `no package.json here to pin ${PACKAGE}` }
  }
  let spec: string | undefined
  try {
    spec = parsePins(manifest, parseCatalog(probe.read(join(root, "pnpm-workspace.yaml")) ?? ""))[PACKAGE]
  } catch {
    return { name, level: "INFO", detail: `${join(root, "package.json")} is not JSON` }
  }
  if (spec === undefined) {
    return { name, level: "INFO", detail: `the repository does not pin ${PACKAGE}` }
  }
  // `workspace:` or a range names no one version: the copy installed under node_modules is the one that runs.
  const pinned = EXACT_VERSION.test(spec) ? spec : manifestVersion(probe, join(root, "node_modules", PACKAGE))
  if (pinned === undefined) {
    return {
      name,
      level: "WARN",
      detail: `the repository pins ${PACKAGE} ${spec}, not installed`,
      remedy: "pnpm install"
    }
  }
  const plugin = runningPluginRoot(probe, claude)
  if (plugin === undefined) {
    return { name, level: "INFO", detail: `no ${PLUGIN_ID} runs here to compare with the pinned ${pinned}` }
  }
  const linked = manifestVersion(probe, join(plugin, PACKAGE))
  if (linked === undefined) {
    return {
      name,
      level: "WARN",
      detail: `the plugin at ${plugin} carries no ${PACKAGE}`,
      remedy: "install the plugin from GitHub with packages in its --sparse set"
    }
  }
  if (linked !== pinned) {
    const remedy = versionBefore(linked, pinned)
      ? `claude plugin update ${PLUGIN_ID}`
      : `pnpm add --save-dev --save-exact ${PACKAGE}@${linked}`
    return {
      name,
      level: "WARN",
      detail: `drift: the plugin runs ${PACKAGE} ${linked} and the repository pins ${pinned}, so its hooks and skills run other code than the Gate`,
      remedy
    }
  }
  return { name, level: "PASS", detail: `${PACKAGE} ${linked} in the plugin and in the repository` }
}

/** Whether `sdlc-sessions` is installed and enabled here, so `/sdlc-delegate` is one the dev can start. */
export function sessionsEnabled(probe: Probe): boolean {
  return listedPlugins(probe)?.find((item) => item.id === SESSIONS_ID)?.enabled === true
}

/**
 * The `dw-sdlc` that a bare command runs, against the one in the `sdlc` plugin's `bin/`: Claude Code adds
 * that directory after the user's own PATH, so a global install ahead of it wins. It never fails.
 */
export function checkBin(probe: Probe, claude: string): Check {
  const name = "bin"
  const plugin = runningPluginRoot(probe, claude)
  if (plugin === undefined) {
    return { name, level: "INFO", detail: `no ${PLUGIN_ID} runs here to hold the dw-sdlc on PATH against` }
  }
  const shipped = join(plugin, "bin", PACKAGE)
  const expected = probe.real(shipped)
  if (expected === undefined) {
    return {
      name,
      level: "WARN",
      detail: `the plugin at ${plugin} ships no bin/${PACKAGE}`,
      remedy: `claude plugin update ${PLUGIN_ID}`
    }
  }
  const first = probe.which(PACKAGE)
  if (first === undefined) {
    return {
      name,
      level: "INFO",
      detail: `no ${PACKAGE} on this PATH; Claude Code adds the plugin's ${shipped} to its Bash tool`
    }
  }
  if (first !== expected) {
    return {
      name,
      level: "WARN",
      detail: `${first} comes first on PATH, not the plugin's ${shipped}, so a skill runs other code than the plugin ships`,
      remedy: "remove the global one, or update it to the plugin's version"
    }
  }
  return { name, level: "PASS", detail: `${shipped} comes first on PATH` }
}

/** `sdlc-sessions`, which a machine may go without, so it never fails: whether it is installed and enabled. */
export function checkSessions(probe: Probe): Check {
  const name = "sessions"
  const list = listedPlugins(probe)
  const entry = list?.find((item) => item.id === SESSIONS_ID)
  if (entry === undefined) {
    if (list === undefined) {
      return { name, level: "INFO", detail: "claude plugin list did not answer" }
    }
    return {
      name,
      level: "INFO",
      detail: `no ${SESSIONS_ID}, so no /sdlc-recap, /sdlc-kickoff or /sdlc-delegate`,
      remedy: `claude plugin install ${SESSIONS_ID} --scope user`
    }
  }
  const version = typeof entry.version === "string" ? entry.version : "?"
  if (entry.enabled !== true) {
    return {
      name,
      level: "WARN",
      detail: `${version} installed but disabled`,
      remedy: `claude plugin enable ${SESSIONS_ID}`
    }
  }
  return { name, level: "PASS", detail: `${version} enabled` }
}

export function versionBefore(version: string, threshold: string): boolean {
  const a = version.split(".").map((part) => Number.parseInt(part, 10))
  const b = threshold.split(".").map((part) => Number.parseInt(part, 10))
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const x = a[i] ?? 0
    const y = b[i] ?? 0
    if (x !== y) {
      return x < y
    }
  }
  return false
}
