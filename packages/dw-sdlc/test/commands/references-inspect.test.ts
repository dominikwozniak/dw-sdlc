// What `dw-sdlc references inspect` answers, the bin spawned on a throwaway repository with local bare
// repositories standing in for GitHub through an `insteadOf` git config: each input form, each stop, the
// ref and its why, each details field, next, the scout deleted and nothing written in the repository.

import assert from "node:assert/strict"
import { mkdirSync, readdirSync, readFileSync } from "node:fs"
import { join, relative } from "node:path"
import { describe, it } from "node:test"
import { pathToFileURL } from "node:url"

import {
  bare,
  commit,
  git,
  githubAt,
  initRepo,
  runReferences,
  scratch,
  tag,
  write,
  writeJson,
  type Run
} from "../references-harness.ts"

const FILE = ".ai/references.json"
const ADD = "dw-sdlc references add --json <<'EOF'\n<entry>\nEOF"
const SIBLINGS = "propose each directory under details.siblings for only, with its count; add it after a yes"
const SKIP = "propose skip from details.counts, with its count; write it after a yes"
const DIR = "pick dir from details.dirs"
const WHAT = "write what and when from details.readmes, in the style of details.entries"

/** Where the bare repositories live, as `<base>/<owner>/<repo>`, and the environment that reaches them. */
const base = scratch("github")
const github = githubAt(base)

/** A work repository at `<owner>/<repo>` under a scratch directory, its bare clone published under `base`. */
function publish(work: string, owner: string, name: string): string {
  return bare(work, join(base, owner, name))
}

function addAll(work: string, message: string): void {
  git(work, "add", "-A")
  commit(work, "-m", message)
}

/** acme/plugins: a part, `pstack/`, its sibling, a vendored directory, a branch with a slash and a tag. */
const plugins = (() => {
  const work = initRepo(scratch("plugins"))
  write(join(work, "README.md"), Array.from({ length: 120 }, (_, index) => `line ${index + 1}`).join("\n"))
  write(join(work, "LICENSE"), "MIT License\n\nCopyright (c) acme\n")
  write(join(work, "pstack/README.md"), "# pstack\n\nSkills for a stack.\n")
  write(join(work, "pstack/LICENSE"), "Apache License\nVersion 2.0\n")
  for (const name of ["a", "b", "c"]) {
    write(join(work, `pstack/skills/${name}/SKILL.md`), `# ${name}\n`)
  }
  write(join(work, "pstack/assets/logo.txt"), "logo\n")
  write(join(work, "harness/pstack/x.md"), "x\n")
  write(join(work, "harness/pstack/y.md"), "y\n")
  for (let index = 0; index < 8; index++) {
    write(join(work, `repos/big/${index}.txt`), `${index}\n`)
  }
  addAll(work, "first")
  tag(work, "v1.0.0")
  const sha = git(work, "rev-parse", "HEAD").trim()
  git(work, "switch", "-q", "-c", "feature/x")
  write(join(work, "extra/note.md"), "note\n")
  addAll(work, "extra")
  git(work, "switch", "-q", "main")
  publish(work, "acme", "plugins")
  return { sha }
})()

/** acme/lib: a Node package, `lib`, released as v1.2.0 with `old/` and v1.3.0 with `new/`, main at v1.3.0. */
;(() => {
  const work = initRepo(scratch("lib"))
  writeJson(join(work, "package.json"), { name: "lib", version: "1.2.0" })
  write(join(work, "old/a.md"), "a\n")
  addAll(work, "1.2.0")
  tag(work, "v1.2.0")
  git(work, "rm", "-q", "-r", "old")
  writeJson(join(work, "package.json"), { name: "lib", version: "1.3.0" })
  write(join(work, "new/b.md"), "b\n")
  addAll(work, "1.3.0")
  tag(work, "v1.3.0")
  publish(work, "acme", "lib")
})()

/** acme/mono: a pnpm workspace whose package `@acme/core` is released as `@acme/core@2.0.0`. */
;(() => {
  const work = initRepo(scratch("mono"))
  writeJson(join(work, "package.json"), { name: "mono", private: true })
  write(join(work, "pnpm-workspace.yaml"), "packages:\n  - 'packages/*'\n")
  writeJson(join(work, "packages/core/package.json"), { name: "@acme/core", version: "2.0.0" })
  addAll(work, "2.0.0")
  tag(work, "@acme/core@2.0.0")
  publish(work, "acme", "mono")
})()

type Answer = {
  repository: string
  reason?: string
  details: Record<string, unknown> & { entries: unknown[] }
  next: unknown[]
}

/** A repository the setup has not touched, with `files` written into it. */
function project(files: Record<string, unknown> = {}): string {
  const root = initRepo(scratch("project"))
  for (const [path, content] of Object.entries(files)) {
    if (typeof content === "string") {
      write(join(root, path), content)
    } else {
      writeJson(join(root, path), content)
    }
  }
  return root
}

/** `references inspect <argument>` from `root`, with a temporary directory of its own. */
function inspect(root: string, argument: string, ...args: string[]): Run & { tmp: string } {
  const tmp = scratch("tmp")
  return { ...runReferences("inspect", [argument, ...args], root, { ...github, TMPDIR: tmp }), tmp }
}

function expectStatus(run: Run, want: number): void {
  assert.equal(run.status, want, `want exit ${want}, got ${run.status}\nstdout: ${run.stdout}\nstderr: ${run.stderr}`)
}

/** The answer of a `--json` run that exits 0. */
function answer(run: Run): Answer {
  expectStatus(run, 0)
  const parsed: unknown = JSON.parse(run.stdout)
  assert.ok(typeof parsed === "object" && parsed !== null, run.stdout)
  return parsed as Answer
}

/** The answer of `references inspect <argument> --json` from `root`. */
function inspected(root: string, argument: string): Answer {
  return answer(inspect(root, argument, "--json"))
}

function entry(fields: Record<string, unknown>): Record<string, unknown> {
  return { what: "a reference", when: "a test reads it", ...fields }
}

/** A project whose References file lists `entries`. */
function listing(...entries: Record<string, unknown>[]): string {
  return project({ [FILE]: { version: 1, references: entries.map(entry) } })
}

/** Every file under `root` with its text, `.git` included. */
function tree(root: string): Record<string, string> {
  const files: Record<string, string> = {}
  for (const found of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (found.isFile()) {
      const path = join(found.parentPath, found.name)
      files[relative(root, path)] = readFileSync(path, "latin1")
    }
  }
  return files
}

describe("owner/repo, a whole repository", () => {
  const run = inspect(project(), "acme/plugins", "--json")
  const { details, next, repository } = answer(run)

  it("names the GitHub repository and drafts the entry with its default branch", () => {
    assert.equal(repository, "https://github.com/acme/plugins")
    assert.deepEqual(details.entry, { repository: "https://github.com/acme/plugins", ref: "main" })
    assert.equal(details.part, null)
    assert.deepEqual(details.siblings, [])
  })

  it("says why: the default branch's head, since this repository has no package.json", () => {
    assert.deepEqual(details.ref, {
      ref: "main",
      why: "the head of the default branch, main; this repository has no package.json, so no dependency pins a release"
    })
  })

  it("counts the files per top-level directory, one level deeper in a large one, with each share", () => {
    assert.deepEqual(details.counts, {
      files: 18,
      dirs: [
        { path: "repos/", files: 8, share: 44.4 },
        { path: "repos/big/", files: 8, share: 44.4 },
        { path: "pstack/", files: 6, share: 33.3 },
        { path: "pstack/skills/", files: 3, share: 16.7 },
        { path: "pstack/assets/", files: 1, share: 5.6 },
        { path: "harness/", files: 2, share: 11.1 }
      ]
    })
  })

  it("reads up to 100 lines of the root README, and the root licence as covering the whole tree", () => {
    const readmes = details.readmes as { file: string; text: string; truncated: boolean }[]
    assert.equal(readmes.length, 1)
    assert.equal(readmes[0]?.file, "README.md")
    assert.equal(readmes[0]?.truncated, true)
    assert.equal(readmes[0]?.text.split("\n").length, 100)
    assert.deepEqual(details.licences, [{ file: "LICENSE", covers: "/", text: "MIT License\n\nCopyright (c) acme" }])
  })

  it("proposes the repository's name and owner-repo as dirs, neither taken", () => {
    assert.deepEqual(details.dirs, [
      { dir: "plugins", taken: false },
      { dir: "acme-plugins", taken: false }
    ])
  })

  it("answers next without the siblings step, which has nothing to act on", () => {
    assert.deepEqual(next, [
      { by: "agent", do: SKIP },
      { by: "agent", do: DIR },
      { by: "agent", do: WHAT },
      { by: "agent", run: ADD }
    ])
  })

  it("deletes the scout before it answers", () => {
    assert.deepEqual(readdirSync(run.tmp), [])
  })
})

describe("a folder link, a part of the repository", () => {
  const { details, next } = inspected(project(), "https://github.com/acme/plugins/tree/main/pstack")

  it("takes the ref the link names and the part after it, said in why", () => {
    assert.deepEqual(details.ref, {
      ref: "main",
      why: "the folder link names main; this repository has no package.json, so no dependency pins a release"
    })
    assert.deepEqual(details.part, { path: "pstack/", files: 6 })
    assert.deepEqual(details.entry, { repository: "https://github.com/acme/plugins", ref: "main", only: ["pstack/"] })
  })

  it("lists each other directory named like the part, with its count", () => {
    assert.deepEqual(details.siblings, [{ path: "harness/pstack/", files: 2 }])
  })

  it("counts inside the part and its siblings, each share out of the whole tree", () => {
    assert.deepEqual(details.counts, {
      files: 18,
      dirs: [
        { path: "pstack/skills/", files: 3, share: 16.7 },
        { path: "pstack/skills/a/", files: 1, share: 5.6 },
        { path: "pstack/skills/b/", files: 1, share: 5.6 },
        { path: "pstack/skills/c/", files: 1, share: 5.6 },
        { path: "pstack/assets/", files: 1, share: 5.6 }
      ]
    })
  })

  it("reads the README and the licence at the root and at the part, each with the path it covers", () => {
    const readmes = details.readmes as { file: string }[]
    assert.deepEqual(
      readmes.map(({ file }) => file),
      ["README.md", "pstack/README.md"]
    )
    assert.deepEqual(details.licences, [
      { file: "LICENSE", covers: "/", text: "MIT License\n\nCopyright (c) acme" },
      { file: "pstack/LICENSE", covers: "pstack/", text: "Apache License\nVersion 2.0" }
    ])
  })

  it("proposes the part's name and owner-repo as dirs", () => {
    assert.deepEqual(
      (details.dirs as { dir: string }[]).map(({ dir }) => dir),
      ["pstack", "acme-plugins"]
    )
  })

  it("answers every step of next, in order", () => {
    assert.deepEqual(next, [
      { by: "agent", do: SIBLINGS },
      { by: "agent", do: SKIP },
      { by: "agent", do: DIR },
      { by: "agent", do: WHAT },
      { by: "agent", run: ADD }
    ])
  })
})

describe("the ref a folder link names", () => {
  it("is the longest branch that leads the link, a slash in its name", () => {
    const { details } = inspected(project(), "https://github.com/acme/plugins/tree/feature/x/extra")
    assert.equal((details.ref as { ref: string }).ref, "feature/x")
    assert.deepEqual(details.part, { path: "extra/", files: 1 })
    assert.deepEqual(details.entry, {
      repository: "https://github.com/acme/plugins",
      ref: "feature/x",
      only: ["extra/"]
    })
  })

  it("is a tag, with no part when the link ends at it", () => {
    const { details } = inspected(project(), "https://github.com/acme/plugins/tree/v1.0.0")
    assert.match((details.ref as { why: string }).why, /^the folder link names v1\.0\.0;/)
    assert.equal(details.part, null)
    assert.deepEqual(details.entry, { repository: "https://github.com/acme/plugins", ref: "v1.0.0" })
  })
})

describe("a URL git can fetch", () => {
  const url = pathToFileURL(join(base, "acme", "plugins")).href
  const { details, repository } = inspected(project(), url)

  it("keeps the URL as the repository and its last two segments for owner-repo", () => {
    assert.equal(repository, url)
    assert.deepEqual(details.entry, { repository: url, ref: "main" })
    assert.deepEqual(
      (details.dirs as { dir: string }[]).map(({ dir }) => dir),
      ["plugins", "acme-plugins"]
    )
  })
})

/** The `details.ref` of `argument` inspected from a project holding `files`. */
function ref(files: Record<string, unknown>, argument = "acme/lib"): Record<string, unknown> {
  return inspected(project(files), argument).details.ref as Record<string, unknown>
}

/** The answer of a stop: a reason and an empty next. */
function stop(root: string, argument: string): Answer {
  const result = inspected(root, argument)
  assert.deepEqual(result.next, [], JSON.stringify(result))
  assert.ok(result.reason !== undefined)
  return result
}

/** The document of a `--json` run that exits 2. */
function stopped(run: Run): { error: string; remedy: string | null; performed: unknown[] } {
  expectStatus(run, 2)
  return JSON.parse(run.stdout)
}

describe("the ref of a repository this one depends on", () => {
  it("is the default when package.json depends on no package it publishes, said", () => {
    assert.deepEqual(ref({ "package.json": { dependencies: { other: "1.0.0" } } }), {
      ref: "main",
      why: "the head of the default branch, main; package.json does not depend on lib, the package it publishes"
    })
  })

  it("is the tag template for an exact pin, the tree read at the pinned tag", () => {
    const { details } = inspected(project({ "package.json": { devDependencies: { lib: "1.2.0" } } }), "acme/lib")
    assert.deepEqual(details.ref, {
      ref: "v{lib}",
      tag: "v1.2.0",
      why: "package.json pins lib at 1.2.0 exactly: tag v1.2.0, as v{lib}, which the Sync fills from the pin"
    })
    assert.deepEqual(details.entry, { repository: "https://github.com/acme/lib", ref: "v{lib}" })
    const dirs = (details.counts as { dirs: { path: string }[] }).dirs.map(({ path }) => path)
    assert.deepEqual(dirs, ["old/"])
  })

  it("is the tag template for a pin through the default catalog, said", () => {
    const files = {
      "package.json": { dependencies: { lib: "catalog:" } },
      "pnpm-workspace.yaml": "catalog:\n  lib: 1.2.0\n"
    }
    assert.deepEqual(ref(files), {
      ref: "v{lib}",
      tag: "v1.2.0",
      why: "package.json pins lib through the default catalog at 1.2.0 exactly: tag v1.2.0, as v{lib}, which the Sync fills from the pin"
    })
  })

  it("is the installed version's tag for a range", () => {
    const files = {
      "package.json": { dependencies: { lib: "^1.2.0" } },
      "node_modules/lib/package.json": { name: "lib", version: "1.3.0" }
    }
    assert.deepEqual(ref(files), {
      ref: "v1.3.0",
      tag: "v1.3.0",
      why: "package.json depends on lib at ^1.2.0: the installed 1.3.0 is tag v1.3.0"
    })
  })

  it("is the default for a range node_modules does not hold, said", () => {
    assert.deepEqual(ref({ "package.json": { dependencies: { lib: "^1.2.0" } } }), {
      ref: "main",
      why: "the head of the default branch, main; package.json depends on lib at ^1.2.0, and node_modules holds no lib"
    })
  })

  it("is the default when no tag names the pinned version, said", () => {
    assert.deepEqual(ref({ "package.json": { dependencies: { lib: "1.9.9" } } }), {
      ref: "main",
      why: "the head of the default branch, main; package.json pins lib at 1.9.9, and no tag names that version"
    })
  })

  it("names a workspace package of a monorepo by its name@version tag", () => {
    assert.deepEqual(ref({ "package.json": { dependencies: { "@acme/core": "2.0.0" } } }, "acme/mono"), {
      ref: "@acme/core@{@acme/core}",
      tag: "@acme/core@2.0.0",
      why: "package.json pins @acme/core at 2.0.0 exactly: tag @acme/core@2.0.0, as @acme/core@{@acme/core}, which the Sync fills from the pin"
    })
  })

  it("takes the pin in place of the ref a folder link names, said", () => {
    const why = ref({ "package.json": { dependencies: { lib: "1.2.0" } } }, "https://github.com/acme/lib/tree/main").why
    assert.match(String(why), /, in place of the link's main$/)
  })
})

describe("a stop: exit 0 with a reason and an empty next", () => {
  it("when an entry lists the whole repository, compared by owner/repo, no .git, case folded", () => {
    const root = listing({ dir: "plugins", repository: "https://github.com/ACME/plugins.git", ref: "main" })
    assert.equal(stop(root, "acme/plugins").reason, ".ai/references.json lists the repository already, as plugins")
  })

  it("before any clone, so a listed repository that is unreachable stops all the same", () => {
    const root = listing({ dir: "gone", repository: "https://github.com/acme/gone", ref: "main" })
    const run = inspect(root, "acme/gone", "--json")
    assert.equal(answer(run).reason, ".ai/references.json lists the repository already, as gone")
    assert.deepEqual(readdirSync(run.tmp), [])
  })

  it("when a whole-repository entry holds the part a folder link names", () => {
    const root = listing({ dir: "plugins", repository: "https://github.com/acme/plugins", ref: "main" })
    assert.equal(
      stop(root, "https://github.com/acme/plugins/tree/main/pstack").reason,
      "plugins holds the whole repository already, pstack/ included"
    )
  })

  it("when an entry holds the same part, compared by its only", () => {
    const root = listing({
      dir: "pstack",
      repository: "https://github.com/acme/plugins",
      ref: "main",
      only: ["pstack/"]
    })
    assert.equal(stop(root, "https://github.com/acme/plugins/tree/main/pstack").reason, "pstack holds pstack/ already")
  })

  it("when an entry's part holds the part a folder link names, or lies inside it", () => {
    const wide = listing({
      dir: "pstack",
      repository: "https://github.com/acme/plugins",
      ref: "main",
      only: ["pstack"]
    })
    assert.equal(
      stop(wide, "https://github.com/acme/plugins/tree/main/pstack/skills").reason,
      "pstack holds pstack/skills/ already, inside pstack/"
    )
    const narrow = listing({
      dir: "skills",
      repository: "https://github.com/acme/plugins",
      ref: "main",
      only: ["pstack/skills/"]
    })
    assert.equal(
      stop(narrow, "https://github.com/acme/plugins/tree/main/pstack").reason,
      "skills holds pstack/skills/, inside pstack/; widen that entry by hand, its only set to pstack/"
    )
  })

  it("when a part entry stands against the whole repository, saying to widen it by hand", () => {
    const root = listing({
      dir: "pstack",
      repository: "https://github.com/acme/plugins",
      ref: "main",
      only: ["pstack/"]
    })
    assert.equal(
      stop(root, "acme/plugins").reason,
      "pstack holds only pstack/ of the repository; widen that entry by hand, its only removed, for the whole of it"
    )
  })

  it("when no branch or tag leads the folder link, as a link to a commit", () => {
    const result = stop(project(), `https://github.com/acme/plugins/tree/${plugins.sha}/pstack`)
    assert.equal(
      result.reason,
      `no branch or tag of the repository leads ${plugins.sha}/pstack, as for a link to a commit`
    )
  })

  it("when the tree at the ref holds no such part, the scout deleted all the same", () => {
    const run = inspect(project(), "https://github.com/acme/plugins/tree/main/nope", "--json")
    assert.equal(answer(run).reason, "the tree at main holds no nope/")
    assert.deepEqual(answer(run).next, [])
    assert.deepEqual(readdirSync(run.tmp), [])
  })
})

describe("a part apart from every listed one", () => {
  const root = listing({
    dir: "acme-plugins",
    repository: "https://github.com/acme/plugins",
    ref: "main",
    only: ["repos/"]
  })
  const result = inspected(root, "https://github.com/acme/plugins/tree/main/pstack")

  it("is a new Reference, with the entries the file holds", () => {
    assert.equal(result.reason, undefined)
    assert.equal(result.next.length, 5)
    assert.deepEqual(result.details.entries, [
      entry({
        dir: "acme-plugins",
        repository: "https://github.com/acme/plugins",
        ref: "main",
        only: ["repos/"],
        skip: []
      })
    ])
  })

  it("marks a dir candidate an entry holds as taken", () => {
    assert.deepEqual(result.details.dirs, [
      { dir: "pstack", taken: false },
      { dir: "acme-plugins", taken: true, by: "the entry of https://github.com/acme/plugins" }
    ])
  })
})

describe("a dir candidate a directory under references/ holds", () => {
  const root = project()
  const other = initRepo(join(root, "references", "plugins"))
  git(other, "remote", "add", "origin", "git@example.com:someone/else.git")
  mkdirSync(join(root, "references", "acme-plugins"), { recursive: true })
  const { details } = inspected(root, "acme/plugins")

  it("is taken by a clone of another repository, and by a directory that is no clone", () => {
    assert.deepEqual(details.dirs, [
      { dir: "plugins", taken: true, by: "references/plugins, a clone of git@example.com:someone/else.git" },
      { dir: "acme-plugins", taken: true, by: "references/acme-plugins, which is no clone" }
    ])
  })

  it("is free when it is a clone of this same repository", () => {
    const again = project()
    const same = initRepo(join(again, "references", "plugins"))
    git(same, "remote", "add", "origin", "https://github.com/Acme/plugins.git")
    assert.deepEqual((inspected(again, "acme/plugins").details.dirs as unknown[])[0], { dir: "plugins", taken: false })
  })
})

describe("the repository it runs in", () => {
  it("is left byte for byte as it was, .git included", () => {
    const root = listing({ dir: "lib", repository: "https://github.com/acme/lib", ref: "main" })
    write(join(root, "references/AGENTS.md"), "# Router\n")
    git(root, "add", "-A")
    commit(root, "-m", "project")
    const before = tree(root)
    answer(inspect(root, "https://github.com/acme/plugins/tree/main/pstack", "--json"))
    assert.deepEqual(tree(root), before)
  })
})

describe("exit 2", () => {
  it("on a refused setup step, with its line in error, before any clone", () => {
    const run = inspect(project({ ".gitignore": "references/\n" }), "acme/missing", "--json")
    const { error, performed } = stopped(run)
    assert.match(error, /^refused\s+\.gitignore/)
    assert.deepEqual(performed, [])
    assert.deepEqual(readdirSync(run.tmp), [])
  })

  it("on an unreachable repository, the scout deleted", () => {
    const run = inspect(project(), "acme/missing", "--json")
    assert.match(stopped(run).error, /^cannot reach https:\/\/github\.com\/acme\/missing: /)
    assert.deepEqual(readdirSync(run.tmp), [])
  })

  it("on a bad argument", () => {
    for (const args of [
      [],
      ["acme/plugins", "acme/lib"],
      ["https://github.com/acme/plugins/pull/1"],
      ["https://github.com/acme/plugins/tree/"],
      ["-x"]
    ]) {
      const run = runReferences("inspect", [...args, "--json"], project(), github)
      assert.equal(run.status, 2, `${args.join(" ")}: ${run.stdout}${run.stderr}`)
    }
  })
})

describe("the plain answer", () => {
  it("prints one line a fact and ends with the steps, each marked agent", () => {
    const run = inspect(project(), "https://github.com/acme/plugins/tree/main/pstack")
    expectStatus(run, 0)
    assert.match(run.stdout, /^repository {2}https:\/\/github\.com\/acme\/plugins$/m)
    assert.match(run.stdout, /^part {2}pstack\/ {2}6 files$/m)
    assert.match(run.stdout, /^sibling {2}harness\/pstack\/ {2}2 files$/m)
    assert.match(run.stdout, /^licence {2}pstack\/LICENSE {2}covers pstack\/ {2}Apache License$/m)
    assert.match(run.stdout, / — agent: pick dir from details\.dirs — agent: write what and when/)
    assert.ok(run.stdout.trimEnd().endsWith(ADD.replace("dw-sdlc", "agent: dw-sdlc")), run.stdout)
  })

  it("ends a stop with its reason and no step", () => {
    const run = inspect(project(), "https://github.com/acme/plugins/tree/main/nope")
    expectStatus(run, 0)
    assert.equal(run.stdout.trimEnd().split("\n").at(-1), "the tree at main holds no nope/")
  })
})

describe("--help", () => {
  const run = runReferences("inspect", ["--help"], project())

  it("states the input forms, the answer, the stops and the exit codes", () => {
    expectStatus(run, 0)
    assert.match(run.stdout, /owner\/repo/)
    assert.match(run.stdout, /https:\/\/github\.com\/<owner>\/<repo>\/tree\/<ref>\/<path>/)
    assert.match(run.stdout, /A folder link names a part/)
    assert.match(run.stdout, /details holds:/)
    assert.match(run.stdout, /A stop is an answer with a reason and an empty next/)
    assert.match(run.stdout, /Exit 0 with the answer or a stop, 2 when it cannot run/)
  })
})
