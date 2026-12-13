// What the release workflow's version job leaves behind on a throwaway repository: a changelog oxfmt
// accepts from a changeset of two paragraphs, which `changeset version` alone writes in a shape oxfmt
// rewrites, and the `sdlc` plugin bumped by the level the package moved.

import assert from "node:assert/strict"
import { copyFileSync, readFileSync, symlinkSync } from "node:fs"
import { join } from "node:path"
import { describe, it } from "node:test"

import { commit, git, initRepo, REPO_ROOT, runCommand, scratch, write, writeJson } from "./harness.ts"

const SCRIPT = "release:version"
const BIN_DIR = join(REPO_ROOT, "node_modules", ".bin")
const UNFORMATTED = "#  Left as it is\n"
const PLUGIN_SCRIPT = "plugins/release-version.ts"
const MANIFEST = "plugins/sdlc/.claude-plugin/plugin.json"
const MARKETPLACE = ".claude-plugin/marketplace.json"

function versionScript(): string {
  const { scripts } = JSON.parse(readFileSync(join(REPO_ROOT, "package.json"), "utf8")) as {
    scripts: Record<string, string>
  }
  const script = scripts[SCRIPT]
  assert.ok(script !== undefined, `package.json has no ${SCRIPT} script`)
  return script
}

/** A committed workspace of the package and the plugins, a pending changeset of two paragraphs and an unformatted file. */
function workspace(): string {
  const root = initRepo(scratch("release"))
  symlinkSync(join(REPO_ROOT, "node_modules"), join(root, "node_modules"))
  copyFileSync(join(REPO_ROOT, "vite.config.ts"), join(root, "vite.config.ts"))
  write(join(root, PLUGIN_SCRIPT), readFileSync(join(REPO_ROOT, PLUGIN_SCRIPT), "utf8"))
  write(join(root, ".gitignore"), "node_modules\n")
  writeJson(join(root, "package.json"), { name: "root", private: true })
  write(join(root, "pnpm-workspace.yaml"), 'packages:\n  - "packages/*"\n')
  writeJson(join(root, "packages/dw-sdlc/package.json"), { name: "dw-sdlc", version: "0.32.0" })
  write(join(root, "packages/dw-sdlc/notes.md"), UNFORMATTED)
  writeJson(join(root, MANIFEST), { name: "sdlc", version: "0.55.0" })
  writeJson(join(root, MARKETPLACE), {
    plugins: [
      { name: "sdlc-sessions", version: "0.9.0" },
      { name: "sdlc", version: "0.55.0" }
    ]
  })
  writeJson(join(root, ".changeset/config.json"), { access: "public" })
  write(
    join(root, ".changeset/two-paragraphs.md"),
    '---\n"dw-sdlc": minor\n---\n\nThe first paragraph.\n\nThe second one.\n'
  )
  git(root, "add", ".")
  commit(root, "-m", "base")
  return root
}

function versions(root: string, path: string): unknown {
  return JSON.parse(readFileSync(join(root, path), "utf8"))
}

describe("the version job", () => {
  it("runs the script through the workflow", () => {
    const workflow = readFileSync(join(REPO_ROOT, ".github/workflows/release.yaml"), "utf8")
    assert.match(workflow, new RegExp(`changesets/action/version@.*\\n\\s+with:\\n\\s+script: pnpm ${SCRIPT}\\n`))
  })

  it("formats the changelog of a changeset of two paragraphs, and no other file", () => {
    const root = workspace()
    const env = { PATH: `${BIN_DIR}:${process.env.PATH ?? ""}` }

    const version = runCommand("sh", ["-c", versionScript()], root, env)
    assert.equal(version.status, 0, `${version.stdout}${version.stderr}`)

    const changelog = readFileSync(join(root, "packages/dw-sdlc/CHANGELOG.md"), "utf8")
    assert.match(changelog, /The first paragraph\./)
    assert.match(changelog, /The second one\./)
    const formatter = runCommand("vp", ["fmt", "--check", "packages/dw-sdlc/CHANGELOG.md"], root, env)
    assert.equal(formatter.status, 0, `${formatter.stdout}${formatter.stderr}\n${changelog}`)
    assert.equal(readFileSync(join(root, "packages/dw-sdlc/notes.md"), "utf8"), UNFORMATTED)
  })

  it("bumps the sdlc plugin by the package's level, in the manifest and the marketplace", () => {
    const root = workspace()
    const env = { PATH: `${BIN_DIR}:${process.env.PATH ?? ""}` }

    const version = runCommand("sh", ["-c", versionScript()], root, env)
    assert.equal(version.status, 0, `${version.stdout}${version.stderr}`)

    assert.deepEqual(versions(root, "packages/dw-sdlc/package.json"), { name: "dw-sdlc", version: "0.33.0" })
    assert.deepEqual(versions(root, MANIFEST), { name: "sdlc", version: "0.56.0" })
    assert.deepEqual(versions(root, MARKETPLACE), {
      plugins: [
        { name: "sdlc-sessions", version: "0.9.0" },
        { name: "sdlc", version: "0.56.0" }
      ]
    })
  })
})
