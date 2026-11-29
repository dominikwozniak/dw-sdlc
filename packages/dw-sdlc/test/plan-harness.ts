// The seam of `worker plan`'s tests: the bin spawned on a throwaway repository with a fake `gh` and a fake `hc`
// first on PATH. A Delegation holds the herdr scenario, so a second call sees the labels the first one set.

import { delimiter, join } from "node:path"

import { type Run, repo, runBin, scratch } from "./harness.ts"
import { fakeHerdr, listing, type Listed, type Table, terminal } from "./hc-harness.ts"
import { fakeGh, type Response } from "./pr-harness.ts"

export const LEAD = "t1"

/** An issue as `gh issue view <n> --json number,title,state,labels,subIssues,blockedBy` answers it. */
export type Issue = {
  number: number
  title?: string
  state?: "OPEN" | "CLOSED"
  labels?: string[]
  /** Its sub-issues. */
  subs?: { number: number; state?: "OPEN" | "CLOSED" }[]
  /** What blocks it. */
  blockedBy?: { number: number; state?: "OPEN" | "CLOSED" }[]
}

/** A Worker of the Lead as herdr holds it. */
export type Worker = {
  address: string
  name: string
  /** The ticket it carries, as `worker start --ticket` labelled it. */
  ticket?: string
  verdict?: string
  state?: "live" | "finished"
  status?: string
}

const FIELDS = "number,title,state,labels,subIssues,blockedBy"

/** A list of issues as gh's `subIssues` and `blockedBy` hold it. */
const nodes = (list: { number: number; state?: string }[]) => ({
  nodes: list.map((one) => ({ number: one.number, state: one.state ?? "OPEN", title: `Issue ${one.number}` })),
  totalCount: list.length
})

export function issueReply(issue: Issue): Response {
  const { number, title = `Ticket ${number} title`, state = "OPEN", labels = [], subs = [], blockedBy = [] } = issue
  return {
    stdout: JSON.stringify({
      number,
      title,
      state,
      labels: labels.map((name) => ({ name })),
      subIssues: nodes(subs),
      blockedBy: nodes(blockedBy)
    })
  }
}

export type Setup = {
  issues?: Issue[]
  workers?: Worker[]
  /** Labels the Lead's terminal already carries. */
  labels?: Record<string, string>
  /** Replies for gh calls that are not an issue read, by the call's words. */
  gh?: Record<string, Response>
  /** A reply for `hc label`, a refusal for instance. */
  label?: Response
}

// `any` because a test reads the answer by path, as the agent reads it, and asserts each value it takes.
export type Planned = Run & { json: () => Record<string, any> }

export type Delegation = {
  /** `dw-sdlc worker plan <args>` from the repository, the Lead being `t1` unless `env` says otherwise. */
  plan: (args: string[], env?: NodeJS.ProcessEnv) => Planned
  hcCalls: () => string[][]
  ghCalls: () => string[][]
  root: string
  /** The folder the Briefs go to. */
  tmp: string
  /** The environment the bin runs under, to spawn it from another folder. */
  env: () => NodeJS.ProcessEnv
  /** The `hc label` calls so far. */
  labelCalls: () => string[][]
}

export function delegation(setup: Setup = {}, files: Record<string, string | object> = {}): Delegation {
  const { issues = [], workers = [], labels = {}, gh: extra = {}, label = {} } = setup
  const commands: Record<string, Response> = { ...extra }
  for (const issue of issues) {
    commands[`issue view ${issue.number} --json ${FIELDS}`] = issueReply(issue)
  }
  const hc: Table = {
    [`get ${LEAD}`]: terminal(LEAD, { labels }),
    ls: listing(
      ...workers.map(({ address, name, state, status }): Listed => ({
        address,
        name,
        parent: LEAD,
        ...(state === undefined ? {} : { state }),
        ...(status === undefined ? {} : { status })
      }))
    ),
    label
  }
  for (const worker of workers) {
    hc[`get ${worker.address}`] = terminal(worker.address, {
      name: worker.name,
      parent: LEAD,
      state: worker.state ?? "live",
      status: worker.status ?? "working",
      labels: {
        role: "worker",
        ...(worker.ticket === undefined ? {} : { "dw-sdlc.ticket": worker.ticket }),
        ...(worker.verdict === undefined ? {} : { "dw-sdlc.verdict": worker.verdict })
      }
    })
  }
  const herdr = fakeHerdr({ hc }, LEAD)
  const github = fakeGh({ commands })
  const ghDir = (github.env.PATH ?? "").split(delimiter)[0] ?? ""
  const root = repo({ files })
  const tmp = scratch("briefs")
  const base: NodeJS.ProcessEnv = {
    ...herdr.env,
    ...github.env,
    PATH: `${ghDir}${delimiter}${herdr.env.PATH ?? ""}`,
    TMPDIR: tmp
  }
  return {
    plan: (args, env = {}) => {
      const run = runBin(["worker", "plan", ...args], root, { ...base, ...env })
      return { ...run, json: () => JSON.parse(run.stdout) as Record<string, any> }
    },
    hcCalls: herdr.hcCalls,
    ghCalls: github.calls,
    labelCalls: () => herdr.hcCalls().filter(([verb]) => verb === "label"),
    env: () => base,
    root,
    tmp
  }
}

/** The path of a Brief file in the folder a plan names it in. */
export const briefIn = (tmp: string, name: string): string => join(tmp, `${name}.md`)
