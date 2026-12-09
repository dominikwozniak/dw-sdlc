// What a repository implies without a config file: the Node package manager its lockfile names and the
// Gate command its manifest's `check` script names. The bottom layer of `agentic-config.ts`.

import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"

import type { Gate, NodePackageManager, ResolvedConfig } from "./agentic-config.ts"

const NODE_LOCKFILES: [string, NodePackageManager][] = [
  ["pnpm-lock.yaml", "pnpm"],
  ["package-lock.json", "npm"],
  ["yarn.lock", "yarn"],
  ["bun.lock", "bun"],
  ["bun.lockb", "bun"]
]

export function inferPackageManagers(root: string): ResolvedConfig["packageManagers"] {
  const managers: ResolvedConfig["packageManagers"] = {}
  const lockfile = NODE_LOCKFILES.find(([file]) => existsSync(join(root, file)))
  if (lockfile !== undefined) {
    managers.node = lockfile[1]
  }
  return managers
}

/** Whether `package.json` at `root` declares a `check` script; a missing or unreadable manifest has none. */
function hasCheckScript(root: string): boolean {
  let manifest: unknown
  try {
    manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8"))
  } catch {
    return false
  }
  if (typeof manifest !== "object" || manifest === null || !("scripts" in manifest)) {
    return false
  }
  const { scripts } = manifest
  return typeof scripts === "object" && scripts !== null && "check" in scripts && typeof scripts.check === "string"
}

/**
 * The Gate with nothing declared: `pnpm check` where the manifest has a `check` script, else no command;
 * no Step, no Check, and the watch for Drift on.
 */
export function inferGate(root: string): Gate {
  const gate: Gate = { steps: [], drift: "fail", checks: { run: [] } }
  if (hasCheckScript(root)) {
    gate.command = "pnpm check"
  }
  return gate
}
