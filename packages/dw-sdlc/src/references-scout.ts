// The scout of `dw-sdlc references inspect`: a shallow, blobless clone of one repository in a temporary
// directory, read for its refs, its tree and a few files, and deleted before the answer. A blob is fetched
// only when it is read, with the Sync's credentials for a GitHub repository.

import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { CannotRun } from "./cannot-run.ts"
import { SLOW_LIMIT_MS } from "./exec.ts"
import { credentials, git, type GitAnswer } from "./git.ts"

/** The refs a repository advertises: its default branch, and each branch and tag by name. */
export type Remote = { defaultBranch: string; heads: string[]; tags: string[] }

/** One file of a tree: its path from the root and its blob. */
export type TreeFile = { path: string; oid: string }

/** Reads the text of tree files, by path. */
export type Reader = (files: TreeFile[]) => Map<string, string>

/** No prompt for a password: an unreachable repository answers, never waits. */
const QUIET = { GIT_TERMINAL_PROMPT: "0" }

/** No maintenance in the background, which would still write in the scout as it is deleted. */
const NO_MAINTENANCE = ["-c", "maintenance.auto=false", "-c", "gc.auto=0"]

export class Scout {
  readonly #base: string
  readonly #dir: string
  readonly #repository: string
  /** The options ahead of every git call. */
  readonly #auth: string[]

  constructor(repository: string) {
    this.#base = mkdtempSync(join(tmpdir(), "dw-sdlc-scout-"))
    this.#dir = join(this.#base, "clone")
    this.#repository = repository
    this.#auth = [...NO_MAINTENANCE, ...credentials(repository)]
  }

  /** Removes the scout and all it fetched. */
  dispose(): void {
    rmSync(this.#base, { recursive: true, force: true })
  }

  #git(cwd: string, args: string[], options: { raw?: boolean; input?: string } = {}): GitAnswer {
    return git(cwd, [...this.#auth, ...args], { limitMs: SLOW_LIMIT_MS, whole: true, env: QUIET, ...options })
  }

  /** What `args` print in the clone; a failure stops the command, naming git's words. */
  #must(args: string[], raw = false): string {
    const answer = this.#git(this.#dir, args, { raw })
    if ("error" in answer) {
      throw new CannotRun(`${this.#repository}: ${answer.error}`, "check the repository and run again")
    }
    return answer.out
  }

  /** The refs the repository advertises; an unreachable one stops the command. */
  remote(): Remote {
    const unreachable = (said: string): CannotRun =>
      new CannotRun(
        `cannot reach ${this.#repository}: ${said}`,
        "check the URL and your access to it; a private GitHub repository needs gh auth login"
      )
    const head = this.#git(this.#base, ["ls-remote", "--symref", this.#repository, "HEAD"])
    if ("error" in head) {
      throw unreachable(head.said)
    }
    const defaultBranch = /^ref: refs\/heads\/(\S+)\tHEAD$/m.exec(head.out)?.[1]
    if (defaultBranch === undefined) {
      throw unreachable("it names no default branch")
    }
    const refs = this.#git(this.#base, ["ls-remote", "--heads", "--tags", "--refs", this.#repository])
    if ("error" in refs) {
      throw unreachable(refs.said)
    }
    const names = refs.out
      .split("\n")
      .map((line) => line.split("\t")[1] ?? "")
      .filter((name) => name !== "")
    const under = (prefix: string): string[] =>
      names.filter((name) => name.startsWith(prefix)).map((name) => name.slice(prefix.length))
    return { defaultBranch, heads: under("refs/heads/"), tags: under("refs/tags/") }
  }

  /** Clones the repository at the branch or tag `ref`, shallow, blobless and without a checkout. */
  clone(ref: string): void {
    const args = ["clone", "--quiet", "--depth", "1", "--filter=blob:none", "--no-checkout", "--branch", ref]
    const answer = this.#git(this.#base, [...args, "--", this.#repository, this.#dir])
    if ("error" in answer) {
      throw new CannotRun(
        `cannot clone ${this.#repository} at ${ref}: ${answer.said}`,
        "check the repository and run again"
      )
    }
  }

  /** Fetches the tag `tag` into the clone; the tree-ish that reads it. */
  fetchTag(tag: string): string {
    this.#must(["fetch", "--quiet", "--depth", "1", "origin", `refs/tags/${tag}`])
    return "FETCH_HEAD"
  }

  /** Every file of the tree at `at`, with its blob; a submodule is no file. */
  files(at: string): TreeFile[] {
    return this.#must(["ls-tree", "-r", "-z", "--full-tree", at], true)
      .split("\0")
      .flatMap((record) => {
        const match = /^\d+ blob ([0-9a-f]+)\t(.+)$/s.exec(record)
        return match === null ? [] : [{ oid: match[1] ?? "", path: match[2] ?? "" }]
      })
  }

  /** The text of each of `files`, by path, fetched in one round trip before each is read. */
  read: Reader = (files) => {
    if (files.length === 0) {
      return new Map()
    }
    // What git runs itself to fetch a partial clone's missing blobs. On a failure each read below
    // fetches its own blob, so the answer is the same, only slower.
    this.#git(
      this.#dir,
      [
        "-c",
        "fetch.negotiationAlgorithm=noop",
        "fetch",
        "--quiet",
        "--no-tags",
        "--no-write-fetch-head",
        "--recurse-submodules=no",
        "--filter=blob:none",
        "--stdin",
        "origin"
      ],
      { input: `${files.map(({ oid }) => oid).join("\n")}\n` }
    )
    return new Map(files.map(({ path, oid }) => [path, this.#must(["cat-file", "blob", oid], true)]))
  }
}
