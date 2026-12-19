// The iOS simulators a Worker lists, a udid a line, in SIMULATOR_FILE of its worktree's own git directory, so
// the file never holds the worktree. The Sweep deletes exactly those, never one by name: another repository's
// live Worker can have a worktree of the same name.

import { existsSync, readFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"

import { exec, TimedOut, whyFailed } from "./exec.ts"
import { asked } from "./git.ts"
import { shellLine } from "./shell-line.ts"
import { sizeOf } from "./sweep-derived-data.ts"
import type { Planned } from "./sweep-removal.ts"

/** The file in a worktree's git directory, `git rev-parse --git-path dw-sdlc-simulators`, that lists its simulators. */
export const SIMULATOR_FILE = "dw-sdlc-simulators"

/** One simulator `xcrun simctl list` names. */
export type Simulator = { udid: string; name: string }

const UDID = /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/i

/** The simulators of this machine, or undefined off macOS and when `xcrun simctl` cannot answer. */
export function simulatorsOf(platform: string = process.platform): Simulator[] | undefined {
  if (platform !== "darwin") {
    return undefined
  }
  let listed: ReturnType<typeof exec>
  try {
    listed = exec("xcrun", ["simctl", "list", "devices", "--json"])
  } catch {
    return undefined
  }
  if (listed.status !== 0) {
    return undefined
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(listed.stdout)
  } catch {
    return undefined
  }
  const devices = (parsed as { devices?: unknown }).devices
  if (typeof devices !== "object" || devices === null) {
    return undefined
  }
  return Object.values(devices).flatMap((runtime: unknown) =>
    Array.isArray(runtime)
      ? runtime.flatMap((device: unknown) => {
          const { udid, name } = (device ?? {}) as { udid?: unknown; name?: unknown }
          return typeof udid === "string" && typeof name === "string" ? [{ udid, name }] : []
        })
      : []
  )
}

/** The udids the worktree at `tree` lists in its SIMULATOR_FILE; none when it has no file or git cannot read it. */
export function registeredIn(tree: string): string[] {
  const path = asked(tree, ["rev-parse", "--path-format=absolute", "--git-path", SIMULATOR_FILE])
  if (path === undefined || !existsSync(path)) {
    return []
  }
  let text: string
  try {
    text = readFileSync(path, "utf8")
  } catch {
    return []
  }
  return [...new Set(text.split("\n").map((line) => line.trim()))].filter((line) => UDID.test(line))
}

/** The folder a simulator keeps its data in, under `home`. */
function folderOf(udid: string, home: string): string {
  return join(home, "Library/Developer/CoreSimulator/Devices", udid)
}

/**
 * The simulators to delete, by worktree: each one a worktree the Sweep removes lists in its SIMULATOR_FILE
 * and `simulators` still names, to go once that worktree is gone. Read before the removal, which takes the file.
 */
export function simulatorPlan(
  simulators: Simulator[] | undefined,
  going: string[],
  home: string = homedir()
): Map<string, Planned[]> {
  const byTree = new Map<string, Planned[]>()
  if (simulators === undefined) {
    return byTree
  }
  for (const tree of going) {
    const planned = registeredIn(tree).flatMap((udid): Planned[] => {
      const simulator = simulators.find((each) => each.udid.toUpperCase() === udid.toUpperCase())
      if (simulator === undefined) {
        return []
      }
      const folder = folderOf(simulator.udid, home)
      const size = existsSync(folder) ? `, ${sizeOf(folder)}` : ""
      const reason = `the iOS simulator ${simulator.name} of ${tree}${size}: its worktree goes`
      return [{ kind: "simulator", name: simulator.udid, reason, tree }]
    })
    if (planned.length > 0) {
      byTree.set(tree, planned)
    }
  }
  return byTree
}

/** The command that deletes the simulator `udid` by hand. */
export function deleteSimulatorCommand(udid: string): string {
  return shellLine(["xcrun", "simctl", "delete", udid])
}

/** Shuts down, when it runs, and deletes the simulator of `item`; why it stays, in simctl's words, or undefined once it is gone. */
export function deleteSimulator(item: Planned): string | undefined {
  try {
    // A simulator that is not booted answers the shutdown with an error the delete does not care about.
    exec("xcrun", ["simctl", "shutdown", item.name])
    const deleted = exec("xcrun", ["simctl", "delete", item.name])
    if (deleted.error !== undefined) {
      return deleted.error.message
    }
    return deleted.status === 0 ? undefined : whyFailed({ ...deleted, status: deleted.status ?? 1 })
  } catch (error) {
    if (error instanceof TimedOut) {
      return error.message
    }
    throw error
  }
}
