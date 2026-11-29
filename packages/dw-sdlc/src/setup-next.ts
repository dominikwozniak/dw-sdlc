// What `dw-sdlc setup` answers as `next`: the one question on a new dependency, the real run after a clean
// dry run, and after a real run the follow-ups of what it wrote. Each is the agent's, in order.

import { COMMITTED_FILE, type NodePackageManager } from "./agentic-config.ts"
import type { NextStep } from "./next-step.ts"
import { NEW_DEPENDENCY } from "./setup-gate.ts"
import type { Step } from "./setup-writer.ts"
import { shellLine } from "./shell-line.ts"

/** The call as the flags name it, and what the answer needs to hand on. */
export type SetupCall = {
  dryRun: boolean
  /** The flags of the call apart from `--dry-run` and `--json`, as typed words. */
  flags: string[]
  root: string | undefined
  home: string | undefined
  manager: NodePackageManager
  /** The version a new dependency pins. */
  version: string
}

/** How each package manager runs the command of a package the repository holds. */
const EXEC: Record<NodePackageManager, string> = { pnpm: "pnpm exec", npm: "npm exec", yarn: "yarn exec", bun: "bun x" }

/** Whether the step is the refusal of a new dependency, which the owner's yes settles. */
function isNewDependency({ file, outcome, detail }: Step): boolean {
  return file === "package.json" && outcome === "refused" && detail?.startsWith(NEW_DEPENDENCY) === true
}

function wrote(steps: Step[], file: string): boolean {
  return steps.some((step) => step.file === file && step.outcome === "wrote")
}

/** `dw-sdlc <command>`, on the repository `--root` names when the call named one. */
function onRoot(call: SetupCall, command: string[], ...extra: string[]): string {
  const root = call.root === undefined ? [] : ["--root", call.root]
  return shellLine(["dw-sdlc", ...command, ...root, ...extra])
}

export function setupNext(steps: Step[], call: SetupCall): NextStep[] {
  const refused = steps.filter(({ outcome }) => outcome === "refused")
  if (refused.length > 0) {
    // A yes settles only the new dependency: any other refusal beside it ends the run first.
    return refused.every(isNewDependency)
      ? [
          {
            by: "agent",
            do: `ask the dev whether to pin dw-sdlc ${call.version} as a devDependency; a yes also adds the gate key; on yes run the dry run again with --add-package`
          }
        ]
      : []
  }
  if (call.dryRun) {
    return [{ by: "agent", run: shellLine(["dw-sdlc", "setup", ...call.flags, "--json"]) }]
  }
  if (!steps.some(({ outcome }) => outcome === "wrote")) {
    return []
  }
  const home = call.home === undefined ? [] : ["--home", call.home]
  return [
    ...(wrote(steps, "package.json") ? [{ by: "agent" as const, run: `${call.manager} install` }] : []),
    { by: "agent", run: onRoot(call, ["config"]) },
    { by: "agent", run: onRoot(call, ["doctor"], ...home, "--json") },
    ...(wrote(steps, COMMITTED_FILE) ? [{ by: "agent" as const, run: `${EXEC[call.manager]} dw-sdlc gate` }] : [])
  ]
}
