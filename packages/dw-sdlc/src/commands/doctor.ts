// `dw-sdlc doctor`: one PASS / WARN / FAIL line per machine check the sdlc plugin relies on, for the
// repository holding --root and the user's home; it installs nothing. FAIL is a guard that does not guard
// (no jq, plugin absent or disabled, an invalid config), WARN a layer missing, loose or out of step, INFO one that does not apply.

import { accessSync, constants, existsSync, readFileSync, realpathSync } from "node:fs"
import { homedir } from "node:os"
import { delimiter, join } from "node:path"

import { findRepository, invalidLayerEffect, resolveConfig } from "../agentic-config.ts"
import { readArgs, rootDir } from "../cannot-run.ts"
import {
  checkBin,
  checkPackage,
  checkPlugin,
  checkSessions,
  parseJson,
  runningPluginRoot,
  sessionsEnabled,
  versionBefore
} from "../doctor-plugins.ts"
import { exec, firstLine, TimedOut } from "../exec.ts"
import { isObject } from "../json-text.ts"
import { type NextStep, stepsEnding } from "../next-step.ts"

export type Level = "PASS" | "WARN" | "FAIL" | "INFO"
/** One line of the answer. `remedy` is the step that clears the line, a command where one does. */
export type Check = { name: string; level: Level; detail: string; remedy?: string }

/** What the doctor asks the machine; the tests answer from canned data. */
export type Probe = {
  /** A command run directly, from `cwd` when given, with its exit status and stdout. */
  run(command: string, args: string[], cwd?: string): { status: number; stdout: string }
  /** A file's text, or undefined when it is absent. */
  read(path: string): string | undefined
  /** The real path of `path`, or undefined when nothing is there. */
  real(path: string): string | undefined
  /** The real path of the first executable `command` on this process's PATH, the one a bare command runs. */
  which(command: string): string | undefined
  /** One line of `command -v <tool>` from a non-interactive login shell, the shell the agent gets. */
  shell(script: string): string
}

export type RepositoryConfig = {
  config: { commit: { convention?: string; pattern?: string; trailer?: string }; footprint: string }
  problems: string[]
  /** The checkout each layer was read from, as `resolveConfig` reports it. */
  sources?: { committed: string | undefined; local: string | undefined }
}

export type Inputs = {
  root: string
  home: string
  /** Claude Code's config dir; `<home>/.claude` when absent. */
  claudeDir?: string
  probe: Probe
  /** Undefined when no repository holds `root`. */
  config: RepositoryConfig | undefined
}

/** Claude Code's config dir: `$CLAUDE_CONFIG_DIR` when set, the way Claude Code reads it, else `~/.claude`. */
export function claudeConfigDir(env: Record<string, string | undefined>, home: string): string {
  return env.CLAUDE_CONFIG_DIR ?? join(home, ".claude")
}

/** rtk find passes -exec through verbatim from this release; before it, `rtk find … -exec` exits 1. */
export const RTK_FIND_EXEC_FIXED = "0.46.0"
export const PNPM_MINIMUM_RELEASE_AGE = 10080

/** A probe past its limit answers as a tool that could not run, so its check reports it and the rest still run. */
function probed(tool: string, args: string[], cwd?: string): ReturnType<typeof exec> | undefined {
  try {
    return exec(tool, args, cwd === undefined ? {} : { cwd })
  } catch (error) {
    if (error instanceof TimedOut) {
      return undefined
    }
    throw error
  }
}

function realPath(path: string): string | undefined {
  try {
    return realpathSync(path)
  } catch {
    return undefined
  }
}

export const realProbe: Probe = {
  run(command, args, cwd) {
    const result = probed(command, args, cwd)
    return { status: result?.status ?? 127, stdout: result?.stdout ?? "" }
  },
  read(path) {
    return existsSync(path) ? readFileSync(path, "utf8") : undefined
  },
  real: realPath,
  which(command) {
    for (const dir of (process.env.PATH ?? "").split(delimiter)) {
      const candidate = join(dir, command)
      try {
        accessSync(candidate, constants.X_OK)
      } catch {
        continue
      }
      return realPath(candidate)
    }
    return undefined
  },
  shell(script) {
    const shell = process.env.SHELL ?? "/bin/sh"
    const result = probed(shell, ["-l", "-c", script])
    return firstLine(result?.stdout ?? "") ?? ""
  }
}

function checkJq(probe: Probe): Check {
  const { status, stdout } = probe.run("jq", ["--version"])
  if (status === 0) {
    return { name: "jq", level: "PASS", detail: stdout.trim() }
  }
  return {
    name: "jq",
    level: "FAIL",
    detail: "missing: every guard is silent without it",
    remedy: "install jq from https://jqlang.org/download/"
  }
}

/** Every hook command string in a settings file, whatever the event and matcher. */
function hookCommands(settings: unknown): string[] {
  if (!isObject(settings) || !isObject(settings.hooks)) {
    return []
  }
  const commands: string[] = []
  for (const groups of Object.values(settings.hooks)) {
    if (!Array.isArray(groups)) {
      continue
    }
    for (const group of groups) {
      if (!isObject(group) || !Array.isArray(group.hooks)) {
        continue
      }
      for (const hook of group.hooks) {
        if (isObject(hook) && typeof hook.command === "string") {
          commands.push(hook.command)
        }
      }
    }
  }
  return commands
}

/** rtk's config.toml: Application Support on macOS, XDG or ~/.config elsewhere. */
export function rtkConfigPath(
  home: string,
  platform: string = process.platform,
  env: Record<string, string | undefined> = process.env
): string {
  if (platform === "darwin") {
    return join(home, "Library", "Application Support", "rtk", "config.toml")
  }
  return join(env.XDG_CONFIG_HOME ?? join(home, ".config"), "rtk", "config.toml")
}

/** The `exclude_commands` list of an rtk config.toml, read with a regex: the file is small and ours. */
export function rtkExcludes(toml: string | undefined): string[] {
  const match = /^\s*exclude_commands\s*=\s*\[([^\]]*)\]/m.exec(toml ?? "")
  if (match === null) {
    return []
  }
  return [...(match[1] ?? "").matchAll(/"([^"]*)"/g)].map((entry) => entry[1] ?? "")
}

// The plugin's rtk-rewrite.sh is the one wiring of `rtk hook claude`; a second one in the user
// settings rewrites again, and in a linked worktree that copy is what the isolation check refuses.
function checkRtk(probe: Probe, home: string, claude: string): Check {
  const rtk = probe.shell("command -v rtk")
  if (rtk === "") {
    return { name: "rtk", level: "PASS", detail: "no rtk on this machine, the plugin's rewrite hook stays silent" }
  }
  const settingsPath = join(claude, "settings.json")
  const settings = parseJson(probe.read(settingsPath))
  const byHand = hookCommands(settings).find((command) => /\brtk\b/.test(command))
  const root = runningPluginRoot(probe, claude)
  if (root === undefined || probe.read(join(root, "hooks", "rtk-rewrite.sh")) === undefined) {
    const meanwhile = byHand === undefined ? "nothing rewrites" : `the hand-wired ${byHand} carries it until then`
    return {
      name: "rtk",
      level: "WARN",
      detail: `rtk at ${rtk} but the plugin running here has no hooks/rtk-rewrite.sh; ${meanwhile}`,
      remedy: "claude plugin update sdlc@dw-sdlc"
    }
  }
  if (byHand !== undefined) {
    return {
      name: "rtk",
      level: "FAIL",
      detail: `${settingsPath} wires rtk by hand (${byHand}), and the plugin's rtk-rewrite.sh already runs it, so the isolation check refuses every git command in a linked worktree`,
      remedy: `remove the rtk hook from ${settingsPath}`
    }
  }
  // The filters that misbehave on the installed release have to sit in exclude_commands.
  const version = probe.run("rtk", ["--version"]).stdout.trim().split(/\s+/)[1] ?? "0"
  const excludes = rtkExcludes(probe.read(rtkConfigPath(home)))
  const missing: { command: string; why: string }[] = []
  if (versionBefore(version, RTK_FIND_EXEC_FIXED) && !excludes.includes("find")) {
    missing.push({ command: "find", why: `find (rtk ${version} refuses find -exec; fixed in ${RTK_FIND_EXEC_FIXED})` })
  }
  if (missing.length > 0) {
    return {
      name: "rtk",
      level: "WARN",
      detail: `rtk ${version} behind the plugin's rewrite hook, but [hooks] exclude_commands lacks ${missing.map(({ why }) => why).join("; ")}`,
      remedy: `add ${missing.map(({ command }) => command).join(", ")} to [hooks] exclude_commands in ${rtkConfigPath(home)}`
    }
  }
  return {
    name: "rtk",
    level: "PASS",
    detail: `rtk ${version} behind the plugin's rewrite hook; exclude_commands: ${excludes.join(", ") || "none"}`
  }
}

/**
 * herdr's `hc` in the agent's shell, which a Lead starts its Workers through. Its absence warns only where
 * `sdlc-sessions` is enabled: a machine with only the guards has no reason to install herdr.
 */
function checkHc(probe: Probe): Check {
  const hc = probe.shell("command -v hc")
  if (hc === "") {
    return {
      name: "hc",
      level: sessionsEnabled(probe) ? "WARN" : "INFO",
      detail: "no hc on PATH, so no /sdlc-delegate",
      remedy: "install herdr to run Workers"
    }
  }
  return { name: "hc", level: "PASS", detail: `${hc}, so a Lead can start Workers` }
}

function checkSafeChain(probe: Probe): Check {
  const binary = probe.shell("command -v safe-chain")
  if (binary === "") {
    return {
      name: "safe chain",
      level: "WARN",
      detail: "absent: the agent shell reaches the registry without Aikido's blocklist",
      remedy: "install Safe Chain from github.com/AikidoSec/safe-chain"
    }
  }
  const npm = probe.shell("command -v npm")
  // The --ci shims put a wrapper on PATH; the laptop install defines a shell function, which
  // `command -v` reports as the bare name.
  const through = npm === "npm" || npm.includes(".safe-chain")
  if (!through) {
    return {
      name: "safe chain",
      level: "WARN",
      detail: `installed (${binary}) but npm resolves to ${npm}, not through it`,
      remedy: "put Safe Chain's shell function or its --ci shims on this shell's PATH"
    }
  }
  return { name: "safe chain", level: "PASS", detail: `${binary}, npm goes through it` }
}

/**
 * pnpm's global `minimumReleaseAge`, asked from the home directory: from a checkout, its own
 * pnpm-workspace.yaml would answer for the machine.
 */
function checkPnpmReleaseAge(probe: Probe, home: string): Check {
  if (probe.shell("command -v pnpm") === "") {
    return { name: "pnpm release age", level: "INFO", detail: "no pnpm in the shell" }
  }
  const { stdout } = probe.run("pnpm", ["config", "get", "minimumReleaseAge"], home)
  const minutes = Number.parseInt(stdout.trim(), 10)
  if (Number.isNaN(minutes) || minutes < PNPM_MINIMUM_RELEASE_AGE) {
    const state = Number.isNaN(minutes) ? "unset" : `${minutes} minutes`
    return {
      name: "pnpm release age",
      level: "WARN",
      detail: `${state} globally: below the ${PNPM_MINIMUM_RELEASE_AGE}-minute baseline`,
      remedy: `pnpm config set --global minimumReleaseAge ${PNPM_MINIMUM_RELEASE_AGE}`
    }
  }
  return { name: "pnpm release age", level: "PASS", detail: `${minutes} minutes globally` }
}

function checkCommitSigning(probe: Probe): Check {
  const { status, stdout } = probe.run("git", ["config", "--global", "commit.gpgsign"])
  if (status === 0 && stdout.trim() === "true") {
    return { name: "commit signing", level: "PASS", detail: "commit.gpgsign true" }
  }
  return {
    name: "commit signing",
    level: "WARN",
    detail: "commit.gpgsign is off, so commits go out unsigned",
    remedy: "git config --global commit.gpgsign true"
  }
}

/** The commit rules in force: a convention, a bare pattern, a bare trailer, or off where no layer sets one. */
function commitRules({ commit }: RepositoryConfig["config"]): string {
  if (commit.convention !== undefined) {
    return commit.convention
  }
  if (commit.pattern !== undefined) {
    return "pattern"
  }
  return commit.trailer === undefined ? "rules off" : "trailer only"
}

function checkConfig(config: RepositoryConfig | undefined, root: string): Check {
  if (config === undefined) {
    return { name: "config", level: "INFO", detail: `no repository found at ${root}; run from one or pass --root` }
  }
  if (config.problems.length > 0) {
    return {
      name: "config",
      level: "FAIL",
      detail: `${invalidLayerEffect(config.config)}: ${config.problems.join("; ")}`,
      remedy: "fix each problem the line names in the config layer it names"
    }
  }
  // A worktree that lacks a layer reads the main checkout's; say so, since the file is not here.
  const borrowed = Object.entries(config.sources ?? {})
    .filter((entry): entry is [string, string] => entry[1] !== undefined && entry[1] !== root)
    .map(([layer, source]) => `; ${layer} layer from ${source}`)
  return {
    name: "config",
    level: "PASS",
    detail: `commit ${commitRules(config.config)}, footprint ${config.config.footprint}${borrowed.join("")}`
  }
}

export function diagnose(inputs: Inputs): Check[] {
  const { probe, home } = inputs
  const claude = inputs.claudeDir ?? join(home, ".claude")
  return [
    checkJq(probe),
    checkPlugin(probe, claude),
    checkPackage(probe, claude, inputs.config === undefined ? undefined : inputs.root),
    checkBin(probe, claude),
    checkSessions(probe),
    checkHc(probe),
    checkRtk(probe, home, claude),
    checkSafeChain(probe),
    checkPnpmReleaseAge(probe, home),
    checkCommitSigning(probe),
    checkConfig(inputs.config, inputs.root)
  ]
}

/** The dev's one step: the remedy of the first FAIL, none without a FAIL. */
export function nextSteps(checks: Check[]): NextStep[] {
  const failed = checks.find((check) => check.level === "FAIL")
  return failed?.remedy === undefined ? [] : [{ by: "dev", run: failed.remedy }]
}

export function render(checks: Check[]): string {
  return checks
    .map((check) => {
      const remedy = check.remedy === undefined ? "" : ` — ${check.remedy}`
      return `${check.level.padEnd(5)} ${check.name.padEnd(17)} ${check.detail}${remedy}`
    })
    .join("\n")
}

/** The plain answer: each line, then the steps of `next` on a last line of their own when there are any. */
function plainAnswer(checks: Check[], next: NextStep[]): string {
  return next.length === 0 ? render(checks) : `${render(checks)}\nnext${stepsEnding(next)}`
}

/** The `--json` answer: `lines` as `{ level, check, text, remedy? }`, and `next`. */
function jsonAnswer(checks: Check[], next: NextStep[]) {
  const lines = checks.map(({ level, name, detail, remedy }) => ({
    level,
    check: name,
    text: detail,
    ...(remedy === undefined ? {} : { remedy })
  }))
  return { lines, next }
}

export const summary = "one PASS / WARN / FAIL line per machine check the sdlc plugin relies on"

const USAGE = `Usage: dw-sdlc doctor [--root <dir>] [--home <dir>] [--json]
  or:  pnpm guardrails:doctor [--root <dir>] [--home <dir>], in a checkout of dw-sdlc

One PASS / WARN / FAIL / INFO line per machine check the sdlc plugin relies on; read-only, it installs
nothing. FAIL is a guard that does not guard, WARN a layer missing, loose or out of step, INFO a check that
does not apply here. A WARN or a FAIL carries its remedy, shown after the line's text.

The answer is the lines and next, the dev's one step: the remedy of the first FAIL, empty without a FAIL.
The plain answer ends with that step. With --json it is one document:
  { lines: [{ level, check, text, remedy? }], next: [{ by: "dev", run }] }
  level  PASS, WARN, FAIL or INFO
  check  the line's name, one of the lines below
  text   what the check found
  remedy the step that clears a WARN or a FAIL, or applies an INFO; a command where one does

The lines:
  jq                the jq every guard needs; FAIL without it
  plugin            sdlc@dw-sdlc installed and enabled; FAIL when absent, disabled, or claude does not answer
  package           the dw-sdlc the plugin links against the one the repository's package.json pins; WARN
                    "drift:" when they differ, so the plugin's hooks and skills run other code than the Gate,
                    with the update or the pin that brings them in step; INFO with no pin
  bin               the dw-sdlc a bare command runs against the plugin's bin/dw-sdlc; WARN when another one
                    comes first on PATH, such as a global install, so a skill runs other code than the plugin
                    ships; remove it, or update it to the plugin's version
  sessions          the optional sdlc-sessions plugin; INFO when not installed, WARN when disabled; never FAIL
  hc                herdr's hc, which a Lead starts its Workers through, on the agent's PATH; WARN when absent
                    with sdlc-sessions enabled, INFO without it; never FAIL
  rtk               rtk not wired by hand beside the plugin's hook, and its misbehaving filters excluded
  safe chain        Aikido's Safe Chain with npm behind it
  pnpm release age  pnpm's global minimumReleaseAge, 10080 minutes or more
  commit signing    commit.gpgsign true in the global git config
  config            the resolved config of the repository holding --root; FAIL on an invalid layer

Exit 0 without a FAIL, 1 with one, 2 when --root names no directory. Under --json exit 2 prints
{ error, remedy, performed } on stdout. Claude Code's settings are read from $CLAUDE_CONFIG_DIR, or ~/.claude
without it; a --home reads <home>/.claude.`

function repositoryConfig(root: string): RepositoryConfig {
  const resolution = resolveConfig(root)
  return {
    config: resolution.config,
    problems: resolution.problems.map(({ file, path, message }) =>
      path === "" ? `${file}: ${message}` : `${file}: ${path}: ${message}`
    ),
    sources: resolution.sources
  }
}

export function run(argv: string[]): number {
  const { values } = readArgs(
    {
      args: argv,
      options: {
        help: { type: "boolean", short: "h" },
        json: { type: "boolean" },
        root: { type: "string" },
        home: { type: "string" }
      }
    },
    USAGE
  )
  if (values.help === true) {
    console.log(USAGE)
    return 0
  }
  const dir = rootDir(values.root)
  const root = findRepository(dir)
  const checks = diagnose({
    root: root ?? dir,
    home: values.home ?? homedir(),
    claudeDir: values.home === undefined ? claudeConfigDir(process.env, homedir()) : join(values.home, ".claude"),
    probe: realProbe,
    config: root === undefined ? undefined : repositoryConfig(root)
  })
  const next = nextSteps(checks)
  console.log(values.json === true ? JSON.stringify(jsonAnswer(checks, next), null, 2) : plainAnswer(checks, next))
  return checks.some((check) => check.level === "FAIL") ? 1 : 0
}
