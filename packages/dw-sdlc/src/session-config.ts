// The config a command carries as `details`, so that no skill reads `dw-sdlc config`. A repository with no
// config gets the defaults of `agentic-config.ts` (`claude`, `sonnet`, `high`, `github`).

import { join } from "node:path"

import { type Footprint, resolveConfig, type WorkerEffort } from "./agentic-config.ts"
import { gitDirs } from "./git.ts"

export type SessionConfig = {
  footprint: Footprint
  worker: { command: string; model: string; effort: WorkerEffort }
  gate: { command: string | null }
  /** Under footprint `local`, the folder every Brief is written to; absent under `github`. */
  briefDir?: string
}

/** The folder of the Briefs: shared by the main checkout and each linked worktree, never committed. */
export function briefDirOf(root: string): string {
  return join(gitDirs(root)?.commonDir ?? join(root, ".git"), "dw-sdlc", "briefs")
}

/** The session config of the repository at `root`, local over committed over inferred. */
export function sessionConfig(root: string): SessionConfig {
  const { footprint, worker, gate } = resolveConfig(root).config
  return {
    footprint,
    worker: { command: worker.command, model: worker.model, effort: worker.effort },
    gate: { command: gate.command ?? null },
    ...(footprint === "local" ? { briefDir: briefDirOf(root) } : {})
  }
}
