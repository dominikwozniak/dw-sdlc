// What a Sweep does with Xcode's DerivedData on macOS: one folder per workspace, its info.plist naming the
// WorkspacePath, which outlives the worktree it was built from. A folder with no readable WorkspacePath,
// as the shared module caches are, is never touched.

import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync, rmSync } from "node:fs"
import { homedir } from "node:os"
import { dirname, join, sep } from "node:path"

import { exec } from "./exec.ts"
import { shellLine } from "./shell-line.ts"
import type { Planned } from "./sweep-removal.ts"

/** One DerivedData folder: its path and the workspace it was built from. */
export type Build = { path: string; workspace: string }

/** The DerivedData folder of this machine, or undefined off macOS and when it does not exist. */
export function derivedDataRoot(platform: string = process.platform, home: string = homedir()): string | undefined {
  if (platform !== "darwin") {
    return undefined
  }
  const root = join(home, "Library/Developer/Xcode/DerivedData")
  return existsSync(root) ? root : undefined
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" }

/** The WorkspacePath of the XML info.plist in `folder`, or undefined when it has none that reads as an absolute path. */
export function workspaceOf(folder: string): string | undefined {
  let text: string
  try {
    text = readFileSync(join(folder, "info.plist"), "utf8")
  } catch {
    return undefined
  }
  const found = /<key>WorkspacePath<\/key>\s*<string>([^<]*)<\/string>/.exec(text)?.[1]
  const path = found?.replaceAll(/&(amp|lt|gt|quot|apos);/g, (_, name: string) => ENTITIES[name] ?? "")
  return path !== undefined && path.startsWith("/") ? path : undefined
}

/** Whether `path` is `dir` or lies below it, compared on a path boundary: worker-1 never holds worker-10. */
export function isWithin(path: string, dir: string): boolean {
  const trimmed = dir.endsWith(sep) ? dir.slice(0, -1) : dir
  return path === trimmed || path.startsWith(`${trimmed}${sep}`)
}

/** Each folder right under `root`, symlinks aside, whose info.plist names its workspace. */
export function buildsOf(root: string): Build[] {
  return readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((entry) => {
      const path = join(root, entry.name)
      const workspace = workspaceOf(path)
      return workspace === undefined ? [] : [{ path, workspace }]
    })
}

/** The disk `path` takes, as `du` counts it, in GB or MB; "size unknown" when `du` cannot answer. */
export function sizeOf(path: string): string {
  const kb = Number(exec("du", ["-sk", path]).stdout.split("\t")[0])
  if (!Number.isFinite(kb) || kb <= 0) {
    return "size unknown"
  }
  return kb >= 1024 * 1024 ? `${(kb / 1024 / 1024).toFixed(1)} GB` : `${Math.max(1, Math.round(kb / 1024))} MB`
}

function planned(build: Build, why: string, tree?: string): Planned {
  const reason = `Xcode's build data of ${build.workspace}, ${sizeOf(build.path)}: ${why}`
  return {
    kind: "derived-data",
    name: build.path,
    reason,
    workspace: build.workspace,
    ...(tree === undefined ? {} : { tree })
  }
}

/**
 * The DerivedData folders to delete: by worktree, each one built inside a worktree the Sweep removes, to go
 * once that worktree is gone; and the orphans, built inside `<main>/.claude/worktrees/` from a workspace that
 * no longer exists, inside no worktree whose folder is still there.
 */
export function derivedDataPlan(
  root: string | undefined,
  main: string,
  going: string[],
  linked: string[]
): { byTree: Map<string, Planned[]>; orphans: Planned[] } {
  const byTree = new Map<string, Planned[]>()
  const orphans: Planned[] = []
  if (root === undefined) {
    return { byTree, orphans }
  }
  const live = linked.filter((path) => existsSync(path))
  const claudeTrees = join(main, ".claude/worktrees")
  for (const build of buildsOf(root)) {
    const tree = going.find((path) => isWithin(build.workspace, path))
    if (tree !== undefined) {
      byTree.set(tree, [...(byTree.get(tree) ?? []), planned(build, "its worktree goes", tree)])
    } else if (
      isWithin(build.workspace, claudeTrees) &&
      !existsSync(build.workspace) &&
      !live.some((path) => isWithin(build.workspace, path))
    ) {
      orphans.push(planned(build, "its workspace is gone"))
    }
  }
  return { byTree, orphans }
}

/** The command that deletes the DerivedData folder at `path` by hand. */
export function deleteCommand(path: string): string {
  return shellLine(["rm", "-rf", path])
}

/**
 * Deletes the DerivedData folder of `item` for good, the Trash freeing no space, once it still lies right
 * under `root` and names the workspace it was judged by, now gone; why it stays, or undefined once it is gone.
 */
export function deleteBuild(root: string, item: Planned): string | undefined {
  const path = item.name
  try {
    if (dirname(realpathSync(path)) !== realpathSync(root) || !lstatSync(path).isDirectory()) {
      return `it is not a folder right under ${root}`
    }
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
  const now = workspaceOf(path)
  if (now === undefined || now !== item.workspace) {
    return "its WorkspacePath changed since the Sweep judged it"
  }
  if (existsSync(now)) {
    return `its workspace ${now} is there again`
  }
  try {
    rmSync(path, { recursive: true })
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
  return undefined
}
