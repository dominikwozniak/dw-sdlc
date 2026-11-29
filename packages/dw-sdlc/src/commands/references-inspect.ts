// `dw-sdlc references inspect` reads one repository through a scout of its own and answers the draft of its
// Reference with every fact the judgement needs. It counts and resolves, never judges, and writes nothing
// in the repository it runs from; `references add` lands the entry the agent writes from it.

import { existsSync } from "node:fs"
import { join } from "node:path"

import { repositoryRoot } from "../agentic-config.ts"
import { CannotRun, readArgs, usageError } from "../cannot-run.ts"
import { asked } from "../git.ts"
import { type NextStep, stepsEnding } from "../next-step.ts"
import { REFERENCES_FILE, readReferences, type Reference } from "../references-key.ts"
import { type FirstRef, type ResolvedRef, resolveRef } from "../references-ref.ts"
import { Scout } from "../references-scout.ts"
import {
  type Counted,
  type Counts,
  counts,
  holds,
  type Licence,
  type Readme,
  readmesAndLicences,
  siblings
} from "../references-tree.ts"
import { stepLines } from "../setup-writer.ts"
import { setup } from "./references-setup.ts"

export const summary = "read a repository and answer the draft of its Reference, for references add"

const USAGE = `Usage: dw-sdlc references inspect <repository> [--json]

<repository> is a URL git can fetch; owner/repo, for https://github.com/owner/repo; or a link to a
folder on GitHub, https://github.com/<owner>/<repo>/tree/<ref>/<path>. A folder link names a part: the
directory the Reference holds alone, the first path of its only. Its ref is the longest branch or tag
that is all of <ref>/<path> or leads it up to a /, and the part is what follows it.

Looks for the refusals of dw-sdlc references setup first, writing nothing. Then clones the repository
shallow and blobless into a temporary directory, the scout, with gh's credentials for a
https://github.com/ URL, reads it and deletes it. It writes nothing in this repository.

One line a fact, ending with the next steps, each marked agent or dev. With --json one document:
repository, reason (a stop's), details and next. details holds:
  ref        ref, the ref for the entry; tag, the tag read when it differs; why: the folder link's ref or
             the default branch's head, unless package.json depends on a package the repository
             publishes: an exact pin, direct or through the default catalog, gives the tag as a
             template the Sync fills, v{name}; a range, the tag of the version node_modules holds;
             no tag for the version, the default, said. Without a package.json, the default, said
  part       path and files of the part, null without one
  siblings   each other directory named like the part's last segment, with its files
  counts     files, the whole tree's; dirs, the files of each directory at the top of the part and of
             each sibling, or of the tree without a part, and one level deeper in a directory that holds
             a quarter of its scope, each with its share of the whole tree in percent
  dirs       the dir candidates, the part's name or the repository's, and owner-repo; taken, and by
             what, when an entry or another clone under references/ holds it
  readmes    the README at the root and at each path the part and its siblings name: file, its first
             100 lines, truncated
  licences   each licence file at the root and at each of those paths: file, the path it covers, its
             first lines
  entry      the draft: repository, ref and only filled
  entries    the entries ${REFERENCES_FILE} holds
next, each step dropped when it has nothing to act on: propose the siblings for only; propose skip from
the counts; pick dir; write what and when; then dw-sdlc references add --json with the entry in a quoted
heredoc, <entry> its only blank.

A stop is an answer with a reason and an empty next: an entry already covers the request, the
repository compared by owner/repo, no .git, case folded, and the part by the entry's only paths (a
part entry against the whole repository says to widen it by hand; a part apart from every listed one is
a new Reference); no branch or tag leads the folder link, as a link to a commit; the tree at the ref
holds no such part.

Exit 0 with the answer or a stop, 2 when it cannot run: a bad argument, an unreachable repository, a
refused setup step. Under --json exit 2 prints { error, remedy, performed } on stdout, performed empty.`

const ADD = "dw-sdlc references add --json <<'EOF'\n<entry>\nEOF"

/** What the argument names: the repository for the entry, its key, its owner and name, a folder link's rest. */
type Input = { repository: string; key: string; owner: string | undefined; name: string; rest: string | undefined }

type Cli = { help: boolean; json: boolean; argument: string | undefined }

function parseCli(argv: string[]): Cli {
  const { values, positionals } = readArgs(
    {
      args: argv,
      allowPositionals: true,
      options: { help: { type: "boolean", short: "h" }, json: { type: "boolean" } }
    },
    USAGE
  )
  if (positionals.length > 1) {
    throw usageError(`one repository, not ${positionals.length}`, USAGE)
  }
  return { help: values.help === true, json: values.json === true, argument: positionals[0] }
}

/** The last two segments of a URL, `owner/repo`, its `.git` and trailing `/` dropped. */
function segments(url: string): string[] {
  return url
    .replace(/\/+$/, "")
    .replace(/\.git$/, "")
    .split(/[/:]/)
    .filter((segment) => segment !== "")
    .slice(-2)
}

/** The repository as entries are compared: `owner/repo`, case folded. */
export function keyOf(url: string): string {
  return segments(url).join("/").toLowerCase()
}

const SEGMENT = /^[\w.-]+$/

/** The GitHub repository `owner/name`, with a folder link's `rest`. */
function github(owner: string, name: string, rest?: string): Input {
  return { repository: `https://github.com/${owner}/${name}`, key: `${owner}/${name}`.toLowerCase(), owner, name, rest }
}

/** What `argument` names, or a bad argument. */
function parseInput(argument: string): Input {
  const short = /^(\w[\w.-]*)\/([\w.-]+)$/.exec(argument)
  if (short !== null) {
    return github(short[1] ?? "", (short[2] ?? "").replace(/\.git$/, ""))
  }
  const link = /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/tree\/(.*)$/.exec(argument)
  if (link !== null) {
    const rest = decodeURIComponent(link[3] ?? "").replace(/\/+$/, "")
    const [owner = "", name = ""] = [link[1], link[2]]
    if (rest === "" || !SEGMENT.test(owner) || !SEGMENT.test(name)) {
      throw new CannotRun(`${argument} names no ref after tree/`, "give the folder link as GitHub shows it")
    }
    return github(owner, name, rest)
  }
  if (/^https:\/\/github\.com\/[^/]+\/[^/]+\/./.test(argument.replace(/\/+$/, ""))) {
    throw new CannotRun(
      `${argument} is neither a repository nor a folder link`,
      "give https://github.com/<owner>/<repo>, owner/repo or a link with tree/ in it"
    )
  }
  if (!/^[^\s-]\S*$/.test(argument)) {
    throw new CannotRun(
      `${JSON.stringify(argument)} is no URL git can fetch`,
      "give a URL with no whitespace and no leading -"
    )
  }
  const [owner, name = ""] = segments(argument).length === 2 ? segments(argument) : [undefined, ...segments(argument)]
  return { repository: argument.replace(/\/+$/, ""), key: keyOf(argument), owner, name, rest: undefined }
}

/** `path` as a directory of the tree: no leading `/`, one trailing `/`. */
function asDir(path: string): string {
  return `${path.replace(/^\/+/, "").replace(/\/+$/, "")}/`
}

/** Why an entry already covers the repository `key`, with `part` or without one; undefined when none does. */
function covered(entries: Reference[], key: string, part: string | undefined): string | undefined {
  for (const entry of entries.filter(({ repository }) => keyOf(repository) === key)) {
    const paths = entry.only.map(asDir)
    if (part === undefined) {
      return paths.length === 0
        ? `${REFERENCES_FILE} lists the repository already, as ${entry.dir}`
        : `${entry.dir} holds only ${paths.join(", ")} of the repository; widen that entry by hand, its only removed, for the whole of it`
    }
    if (paths.length === 0) {
      return `${entry.dir} holds the whole repository already, ${part} included`
    }
    const holding = paths.find((path) => part.startsWith(path))
    if (holding !== undefined) {
      return `${entry.dir} holds ${part} already${holding === part ? "" : `, inside ${holding}`}`
    }
    const inside = paths.find((path) => path.startsWith(part))
    if (inside !== undefined) {
      return `${entry.dir} holds ${inside}, inside ${part}; widen that entry by hand, its only set to ${part}`
    }
  }
  return undefined
}

/** The longest branch or tag that is all of `rest` or leads it up to a `/`, and the part after it. */
function splitRest(rest: string, refs: string[]): { ref: string; part: string | undefined } | undefined {
  const ref = refs
    .filter((name) => rest === name || rest.startsWith(`${name}/`))
    .reduce<string | undefined>((longest, name) => (name.length > (longest?.length ?? -1) ? name : longest), undefined)
  if (ref === undefined) {
    return undefined
  }
  const part = rest.slice(ref.length + 1)
  return { ref, part: part === "" ? undefined : asDir(part) }
}

type Candidate = { dir: string; taken: boolean; by?: string }

/** `name` as a dir the parser takes, lower case: letters, digits, `_`, `.` and `-`, not starting with `.` or `-`. */
function dirName(name: string): string {
  return name
    .toLowerCase()
    .replaceAll(/[^\w.-]+/g, "-")
    .replace(/^[.-]+/, "")
}

/** `count` files, or one file. */
function filesOf(count: number): string {
  return count === 1 ? "1 file" : `${count} files`
}

/** The dir candidates, each marked when an entry or a clone of another repository under references/ holds it. */
function candidates(root: string, entries: Reference[], input: Input, part: string | undefined): Candidate[] {
  const first = dirName(part?.split("/").at(-2) ?? input.name)
  const names = [first, ...(input.owner === undefined ? [] : [dirName(`${input.owner}-${input.name}`)])]
  return [...new Set(names)]
    .filter((dir) => dir !== "")
    .map((dir) => {
      const entry = entries.find((reference) => reference.dir === dir)
      if (entry !== undefined) {
        return { dir, taken: true, by: `the entry of ${entry.repository}` }
      }
      const clone = join(root, "references", dir)
      if (!existsSync(clone)) {
        return { dir, taken: false }
      }
      const origin = existsSync(join(clone, ".git")) ? asked(clone, ["remote", "get-url", "origin"]) : undefined
      if (origin === undefined) {
        return { dir, taken: true, by: `references/${dir}, which is no clone` }
      }
      return keyOf(origin) === input.key
        ? { dir, taken: false }
        : { dir, taken: true, by: `references/${dir}, a clone of ${origin}` }
    })
}

/** The draft of the entry: the fields inspect fills, the agent writing the rest. */
type Draft = Pick<Reference, "repository" | "ref"> & { only?: string[] }

type Details = {
  ref?: ResolvedRef
  part: (Counted | { path: string }) | null
  siblings?: Counted[]
  counts?: Counts
  dirs?: Candidate[]
  readmes?: Readme[]
  licences?: Licence[]
  entry?: Draft
  entries: Reference[]
}

type Answer = { repository: string; reason?: string; details: Details; next: NextStep[] }

/** The steps of a full answer, each dropped when its details hold nothing to act on. */
function nextSteps(details: Details): NextStep[] {
  const steps: NextStep[] = []
  if ((details.siblings ?? []).length > 0) {
    steps.push({
      by: "agent",
      do: "propose each directory under details.siblings for only, with its count; add it after a yes"
    })
  }
  if ((details.counts?.dirs ?? []).length > 0) {
    steps.push({ by: "agent", do: "propose skip from details.counts, with its count; write it after a yes" })
  }
  steps.push(
    { by: "agent", do: "pick dir from details.dirs" },
    { by: "agent", do: "write what and when from details.readmes, in the style of details.entries" },
    { by: "agent", run: ADD }
  )
  return steps
}

/** Reads the repository `input` names through a scout, for the repository at `root` and its entries. */
function inspect(root: string, input: Input, entries: Reference[]): Answer {
  const stop = (reason: string, details: Partial<Details> = {}): Answer => ({
    repository: input.repository,
    reason,
    details: { part: null, ...details, entries },
    next: []
  })
  if (input.rest === undefined) {
    const reason = covered(entries, input.key, undefined)
    if (reason !== undefined) {
      return stop(reason)
    }
  }
  const scout = new Scout(input.repository)
  try {
    const remote = scout.remote()
    let first: FirstRef = {
      ref: remote.defaultBranch,
      why: `the head of the default branch, ${remote.defaultBranch}`,
      fromLink: false
    }
    let part: string | undefined
    if (input.rest !== undefined) {
      const split = splitRest(input.rest, [...remote.heads, ...remote.tags])
      if (split === undefined) {
        return stop(`no branch or tag of the repository leads ${input.rest}, as for a link to a commit`)
      }
      part = split.part
      const reason = covered(entries, input.key, part)
      if (reason !== undefined) {
        return stop(reason, { part: part === undefined ? null : { path: part } })
      }
      first = { ref: split.ref, why: `the folder link names ${split.ref}`, fromLink: true }
    }
    scout.clone(first.ref)
    let files = scout.files("HEAD")
    const ref = resolveRef(root, first, files, remote.tags, scout.read)
    if (ref.tag !== undefined && ref.tag !== first.ref) {
      files = scout.files(scout.fetchTag(ref.tag))
    }
    if (part !== undefined && !holds(files, part)) {
      return stop(`the tree at ${ref.tag ?? ref.ref} holds no ${part}`, { ref, part: { path: part } })
    }
    const partSiblings = part === undefined ? [] : siblings(files, part)
    const paths = part === undefined ? [] : [part, ...partSiblings.map(({ path }) => path)]
    const details: Details = {
      ref,
      part: part === undefined ? null : { path: part, files: files.filter(({ path }) => path.startsWith(part)).length },
      siblings: partSiblings,
      counts: counts(files, paths),
      dirs: candidates(root, entries, input, part),
      ...readmesAndLicences(files, paths, scout.read),
      entry: { repository: input.repository, ref: ref.ref, ...(part === undefined ? {} : { only: [part] }) },
      entries
    }
    return { repository: input.repository, details, next: nextSteps(details) }
  } finally {
    scout.dispose()
  }
}

/** One line a fact of the answer, ending with its reason or its read. */
function plainLines(answer: Answer): string[] {
  const { details } = answer
  const lines = [`repository  ${answer.repository}`]
  if (details.ref !== undefined) {
    lines.push(
      `ref  ${details.ref.ref}${details.ref.tag === undefined ? "" : ` (${details.ref.tag})`}  ${details.ref.why}`
    )
  }
  if (details.part !== null) {
    lines.push(`part  ${details.part.path}${"files" in details.part ? `  ${filesOf(details.part.files)}` : ""}`)
  }
  for (const sibling of details.siblings ?? []) {
    lines.push(`sibling  ${sibling.path}  ${filesOf(sibling.files)}`)
  }
  if (details.counts !== undefined) {
    lines.push(`tree  ${filesOf(details.counts.files)}`)
    for (const dir of details.counts.dirs) {
      lines.push(`count  ${dir.path}  ${filesOf(dir.files)}  ${dir.share}%`)
    }
  }
  for (const readme of details.readmes ?? []) {
    lines.push(`readme  ${readme.file}`)
  }
  for (const licence of details.licences ?? []) {
    lines.push(`licence  ${licence.file}  covers ${licence.covers}  ${licence.text.split("\n")[0] ?? ""}`)
  }
  for (const candidate of details.dirs ?? []) {
    lines.push(`dir  ${candidate.dir}${candidate.taken ? `  taken by ${candidate.by ?? "another"}` : ""}`)
  }
  if (details.entry !== undefined) {
    lines.push(`entry  ${JSON.stringify(details.entry)}`)
  }
  return lines
}

export function run(argv: string[]): number {
  const cli = parseCli(argv)
  if (cli.help) {
    console.log(USAGE)
    return 0
  }
  if (cli.argument === undefined) {
    throw usageError("no repository given", USAGE)
  }
  const input = parseInput(cli.argument)

  const root = repositoryRoot(process.cwd())
  const refused = setup(root, true).find((step) => step.outcome === "refused")
  if (refused !== undefined) {
    throw new CannotRun(stepLines([refused], true).join(""), "fix it by hand, then call again")
  }
  const reading = readReferences(root)
  if ("problem" in reading) {
    throw new CannotRun(reading.problem, "fix it by hand, then call again")
  }

  const answer = inspect(root, input, reading.references ?? [])
  if (cli.json) {
    process.stdout.write(`${JSON.stringify(answer, null, 2)}\n`)
  } else {
    const last = answer.reason ?? `inspected ${answer.repository} at ${answer.details.ref?.ref ?? ""}`
    console.log([...plainLines(answer), `${last}${stepsEnding(answer.next)}`].join("\n"))
  }
  return 0
}
