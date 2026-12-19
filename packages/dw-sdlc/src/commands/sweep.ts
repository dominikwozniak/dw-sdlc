// `dw-sdlc sweep`: removes each linked worktree whose whole set passes and each Landed local branch.
// docs/adr/0015 sets its bounds: it runs from the main checkout, never forces and never writes to a remote.

import { findRepository, mainCheckout } from "../agentic-config.ts"
import { CannotRun, readArgs, usageError } from "../cannot-run.ts"
import { type NextStep, stepsEnding } from "../next-step.ts"
import { derivedDataRoot } from "../sweep-derived-data.ts"
import { judge } from "../sweep-plan.ts"
import { apply, type Item, type Planned } from "../sweep-removal.ts"
import { simulatorsOf } from "../sweep-simulators.ts"
import { readTerminals, sweepingTerminal } from "../sweep-terminals.ts"

export const summary = "removes Landed branches and clean worktrees whose work has landed, names what it keeps"

const USAGE = `Usage: dw-sdlc sweep [--dry-run] [--json]

Run from the main checkout. Fetches origin, reads the base branch as the guards do (baseBranch of the
config, else the branch origin/HEAD names) and removes, never forcing:
  every linked worktree, wherever it lies, whose whole set passes: no modified or untracked file (ignored
  files aside), no paused rebase, merge, cherry-pick, revert or bisect, no lock but a stale Claude Code
  one, and its HEAD Landed, on a branch or detached; the branch it had checked out goes right after it. A
  Claude Code lock, "claude session <name> (pid <N> start <time>)", is stale when no process N runs or N
  started at another time; it is lifted just before its worktree goes, and lifted for no worktree that stays;
  every other local branch that is Landed: its work is on the base, as a squash merge leaves it, or,
  when the local objects show no such commit, gh names a merged pull request of origin whose head is its
  tip and whose merge commit is on the base; the reason then names that pull request. No answer from gh,
  absent, failing or past 10 s, leaves the branch kept.
It keeps, and names with the reason and the command to run yourself:
  a worktree that fails the set: the files that hold it with the forced removal, the paused operation, the
  lock's reason with git worktree unlock, a live Claude Code lock named by its pid, a HEAD that is not Landed;
  the default branch, the base branch, a protected branch and a branch a kept worktree has checked out or a
  rebase paused there works on; a
  Landed branch the main checkout has checked out, clean and with nothing paused, with git switch to the base;
  a branch whose work is on no commit of the base, with the forced delete.
It reads each worktree again just before it goes, its Worker stopped: one whose HEAD, branch or lock changed
since it was judged, or that holds a file or a paused operation by then, stays. A branch goes only while it
points at the commit judged Landed; one that moved since stays.
It never changes anything on a remote: the fetch only writes remote-tracking refs. A removal git refuses is
kept with git's words, one that outlives its time limit with the limit it hit, and the sweep goes on.

In herdr ($HC_TERMINAL_ID set) it reads, with hc, the Workers of this session, the terminals whose parent is
this one, and every other live terminal. A Worker that has reported its end, which is a Recap of done or park
delivered by dw-sdlc worker report and left as the label dw-sdlc.verdict on its terminal, is stopped (hc kill)
then removed (hc rm) when its worktree goes in the same Sweep or its folder is already gone; a Worker whose
turn ended with no such report, as at a round of a grilling or a wait, is kept like one at work, and so is its
worktree. A message that resumes a Worker clears that label (dw-sdlc worker resume), so it is kept again until
it reports its end once more. A worktree is judged whole first, so no Worker is stopped beside work it could
still commit. A live Claude Code lock on that worktree that names the Worker's own program, the pid hc get
reports, does not keep it: once the Worker is stopped the lock is read again and lifted only when it is stale
then, else the worktree stays. A finished Worker of this session is removed. This session's own terminal and another
session's are never stopped: a worktree one is in stays, named with the terminal's address and place and
hc kill as the dev's command. Outside herdr no terminal is read, and the output says so. An hc that fails
ends the Sweep with exit 2 before anything is removed.

On macOS it deletes, for good, each folder of ~/Library/Developer/Xcode/DerivedData whose info.plist names
a WorkspacePath inside a worktree it removed, right after that worktree goes, and each one whose
WorkspacePath lies under .claude/worktrees/ of the main checkout, no longer exists and is inside no worktree
still on disk. A folder with no readable WorkspacePath, as Xcode's shared caches, stays untouched. The reason
names the workspace and the size. A delete that fails is kept with its error and rm -rf as the dev's command,
and leaves the exit as it is. Off macOS, or with no DerivedData folder, it reads nothing there.

On macOS it also deletes, right after a worktree goes, each iOS simulator that worktree lists: a Worker that
creates one appends its udid, a line each, to the file git rev-parse --git-path dw-sdlc-simulators names in
its worktree, the worktree's own git directory, so the file never holds the worktree. It reads the file
before the worktree goes and deletes only a udid xcrun simctl still lists, shutting it down first; never a
simulator by its name. The reason names the simulator, its worktree and its size. A delete that fails is kept
with its error and xcrun simctl delete as the dev's command, and leaves the exit as it is. Off macOS, or when
xcrun simctl cannot answer, it reads no simulator.

--dry-run removes and stops nothing and answers the same items. One line an item, or one document with --json:
  { dryRun, terminalsRead, base, removed: [item], kept: [item], next }, an item { kind, name, reason,
  command? }, kind branch, worktree, lock (a lifted one), terminal, derived-data or simulator, name its
  path, its address or its udid, command the one the dev would run for a kept item.
next holds one { by: "dev", run: <command> } for each kept item that has a command, in item order, and
none for an item without one; the plain output ends with one line, "next" and each step as
" — dev: <command>", and with no line when next is empty.

Exit 0 nothing is kept but the default, the base or a protected branch, a DerivedData folder or a simulator,
1 something else is, 2 when it cannot run: in a linked worktree, with no base to read, when the fetch fails or when hc
fails in herdr.
Under --json exit 2 prints { error, remedy, performed } on stdout, with no next; performed is empty, as exit 2
comes before anything is removed. In a linked worktree the remedy is "run /sdlc-sweep from the main checkout".`

type Shown = Item & { command?: string | null }

type Sweep = {
  dryRun: boolean
  terminalsRead: boolean
  base: string
  removed: Shown[]
  kept: Shown[]
  next: NextStep[]
}

/** One step for the dev per kept item that has a command, in item order. */
function nextOf(kept: Shown[]): NextStep[] {
  return kept.flatMap(({ command }): NextStep[] => (command ? [{ by: "dev", run: command }] : []))
}

/** The removed items as the Sweep tells them: a stale lock lifted comes just before its worktree. */
function shownOf(removed: Planned[]): Shown[] {
  return removed.flatMap(({ kind, name, reason, stale, workerLock }) => {
    const item: Shown = { kind, name, reason }
    if (workerLock !== undefined) {
      const why = `held by its Worker's program, pid ${workerLock.pid}: lifted once the stop leaves it stale`
      return [{ kind: "lock", name, reason: why }, item]
    }
    return stale === undefined ? [item] : [{ kind: "lock", name, reason: stale.why }, item]
  })
}

function verbOf(kind: string, dryRun: boolean): string {
  if (kind === "lock") {
    return dryRun ? "would lift" : "lifted"
  }
  if (kind === "derived-data" || kind === "simulator") {
    return dryRun ? "would delete" : "deleted"
  }
  return dryRun ? "would remove" : "removed"
}

function linesOf({ dryRun, terminalsRead, removed, kept, next }: Sweep): string {
  const out = [
    ...removed.map(({ kind, name, reason }) => `${verbOf(kind, dryRun)} ${kind} ${name} — ${reason}`),
    ...kept.map(({ kind, name, reason, command }) => {
      return `kept ${kind} ${name} — ${reason}${command === null || command === undefined ? "" : `; to remove it yourself: ${command}`}`
    })
  ]
  const note = terminalsRead ? [] : ["terminals not read — outside herdr, $HC_TERMINAL_ID is not set"]
  const steps = next.length === 0 ? [] : [`next${stepsEnding(next)}`]
  return [...(out.length === 0 ? ["nothing to sweep"] : out), ...note, ...steps].join("\n")
}

function parseCli(argv: string[]): { help: boolean; json: boolean; dryRun: boolean } {
  const { values, positionals } = readArgs(
    {
      args: argv,
      allowPositionals: true,
      options: {
        help: { type: "boolean", short: "h" },
        json: { type: "boolean" },
        "dry-run": { type: "boolean" }
      }
    },
    USAGE
  )
  if (positionals.length > 0 && values.help !== true) {
    throw usageError(`it takes no argument, not ${JSON.stringify(positionals[0])}`, USAGE)
  }
  return { help: values.help === true, json: values.json === true, dryRun: values["dry-run"] === true }
}

function sweep(json: boolean, dryRun: boolean): number {
  const root = findRepository(process.cwd())
  if (root === undefined) {
    throw new CannotRun(`no git repository holds ${process.cwd()}`, "run it from the main checkout")
  }
  const main = mainCheckout(root)
  if (main !== undefined) {
    throw new CannotRun(`${root} is a linked worktree`, "run /sdlc-sweep from the main checkout")
  }
  const own = sweepingTerminal()
  const terminals = own === undefined ? undefined : readTerminals(own)
  const derivedData = derivedDataRoot()
  const judged = judge(root, terminals, derivedData, simulatorsOf())
  const { base, removed, kept } = dryRun ? judged : apply(judged, root, derivedData)
  const keptShown: Shown[] = kept.map(({ kind, name, reason, command }) => ({ kind, name, reason, command }))
  const done: Sweep = {
    dryRun,
    terminalsRead: terminals !== undefined,
    base,
    removed: shownOf(removed),
    kept: keptShown,
    next: nextOf(keptShown)
  }
  process.stdout.write(`${json ? JSON.stringify(done, null, 2) : linesOf(done)}\n`)
  return kept.some(({ dev }) => dev) ? 1 : 0
}

export function run(argv: string[]): number {
  const cli = parseCli(argv)
  if (cli.help) {
    process.stdout.write(`${USAGE}\n`)
    return 0
  }
  return sweep(cli.json, cli.dryRun)
}
