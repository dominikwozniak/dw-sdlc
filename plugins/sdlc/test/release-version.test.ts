// The plugin's half of `pnpm release:version`: run on a throwaway repository after the package's version
// moved, it moves the `sdlc` plugin and its marketplace entry by the same level and leaves the rest as written.

import assert from "node:assert/strict"
import { execFileSync, spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { describe, it } from "node:test"

import { bump, bumpLevel } from "../../release-version.ts"

const SCRIPT = join(import.meta.dirname, "..", "..", "release-version.ts")

const MANIFEST = "plugins/sdlc/.claude-plugin/plugin.json"
const MARKETPLACE = ".claude-plugin/marketplace.json"
const PACKAGE = "packages/dw-sdlc/package.json"

function marketplace(sdlc: string, sessions: string): string {
  return [
    "{",
    '  "name": "dw-sdlc",',
    '  "plugins": [',
    `    { "name": "sdlc-sessions", "version": "${sessions}", "source": "./plugins/sdlc-sessions" },`,
    "    {",
    '      "name": "sdlc",',
    `      "version": "${sdlc}",`,
    '      "source": "./plugins/sdlc"',
    "    }",
    "  ]",
    "}",
    ""
  ].join("\n")
}

function manifest(version: string): string {
  return `{\n  "name": "sdlc",\n  "version": "${version}",\n  "hooks": {}\n}\n`
}

function write(dir: string, path: string, text: string): void {
  mkdirSync(dirname(join(dir, path)), { recursive: true })
  writeFileSync(join(dir, path), text)
}

/** A repository whose HEAD holds the package at `from`, its tree at `to`, and the plugin at `plugin` in both files. */
function repo(from: string, to: string, plugin: string, listed = plugin): string {
  const dir = mkdtempSync(join(tmpdir(), "release-version-"))
  const git = (...args: string[]): void => {
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...args], {
      cwd: dir,
      stdio: "ignore"
    })
  }
  git("init", "-q")
  write(dir, PACKAGE, `{ "name": "dw-sdlc", "version": "${from}" }\n`)
  write(dir, MANIFEST, manifest(plugin))
  write(dir, MARKETPLACE, marketplace(listed, "0.9.0"))
  git("add", ".")
  git("commit", "-q", "-m", "base")
  write(dir, PACKAGE, `{ "name": "dw-sdlc", "version": "${to}" }\n`)
  return dir
}

function run(dir: string) {
  return spawnSync(process.execPath, [SCRIPT, "--root", dir], { encoding: "utf8" })
}

describe("the level of a package release", () => {
  it("names the first part that moved", () => {
    assert.equal(bumpLevel("0.32.0", "0.32.1"), "patch")
    assert.equal(bumpLevel("0.32.4", "0.33.0"), "minor")
    assert.equal(bumpLevel("0.33.0", "1.0.0"), "major")
  })

  it("is none for the same version or one behind", () => {
    assert.equal(bumpLevel("0.33.0", "0.33.0"), null)
    assert.equal(bumpLevel("0.33.0", "0.32.9"), null)
  })

  it("raises the plugin by it, the parts after it reset", () => {
    assert.equal(bump("0.55.3", "patch"), "0.55.4")
    assert.equal(bump("0.55.3", "minor"), "0.56.0")
    assert.equal(bump("0.55.3", "major"), "1.0.0")
  })
})

describe("the release script", () => {
  const releases: [string, string][] = [
    ["0.32.1", "0.55.1"],
    ["0.33.0", "0.56.0"],
    ["1.0.0", "1.0.0"]
  ]
  for (const [to, plugin] of releases) {
    it(`moves the plugin to ${plugin} when the package moves 0.32.0 → ${to}`, () => {
      const dir = repo("0.32.0", to, "0.55.0")
      const result = run(dir)
      assert.equal(result.status, 0, result.stderr)
      assert.equal(readFileSync(join(dir, MANIFEST), "utf8"), manifest(plugin))
      assert.equal(readFileSync(join(dir, MARKETPLACE), "utf8"), marketplace(plugin, "0.9.0"))
    })
  }

  it("moves nothing when the package keeps its version", () => {
    const dir = repo("0.32.0", "0.32.0", "0.55.0")
    const result = run(dir)
    assert.equal(result.status, 0, result.stderr)
    assert.match(result.stdout, /keeps its version/)
    assert.equal(readFileSync(join(dir, MANIFEST), "utf8"), manifest("0.55.0"))
    assert.equal(readFileSync(join(dir, MARKETPLACE), "utf8"), marketplace("0.55.0", "0.9.0"))
  })

  it("fails and writes nothing when the manifest and the marketplace disagree", () => {
    const dir = repo("0.32.0", "0.33.0", "0.55.0", "0.54.0")
    const result = run(dir)
    assert.equal(result.status, 1)
    assert.match(result.stderr, /is at 0\.55\.0 and .* lists sdlc at 0\.54\.0/)
    assert.equal(readFileSync(join(dir, MANIFEST), "utf8"), manifest("0.55.0"))
  })
})
