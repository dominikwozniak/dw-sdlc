// What block-never-ending.sh refuses (exit 2) and lets through (exit 0), fed the real hook payload: every
// row of the built-in list, the launchers a command hides behind, a backgrounded call, and the rows a
// repository adds under guardrails.neverEnding.

import assert from "node:assert/strict"
import { mkdirSync } from "node:fs"
import { join } from "node:path"
import { describe, it } from "node:test"

import { expectExit, initRepo, runHook, scratch, writeJson, type Verdict } from "../harness.ts"

const TMP = scratch("never-ending")
const PLAIN = initRepo(join(TMP, "plain"))
const OWN = initRepo(join(TMP, "own"))
mkdirSync(join(OWN, "src"))
writeJson(join(OWN, ".ai", "agentic.config.json"), {
  guardrails: {
    neverEnding: [{ command: "pnpm storybook", instead: "pnpm build-storybook" }, { command: "tail -f" }]
  }
})
// A local file that drops a committed row is refused as a whole; the committed rows still hold.
const DROPPED = initRepo(join(TMP, "dropped"))
writeJson(join(DROPPED, ".ai", "agentic.config.json"), { guardrails: { neverEnding: [{ command: "pnpm storybook" }] } })
writeJson(join(DROPPED, ".ai", "agentic.config.local.json"), { guardrails: { neverEnding: [] } })

function run(command: string, cwd: string, background = false): Verdict {
  return runHook("block-never-ending", {
    hook_event_name: "PreToolUse",
    tool_name: "Bash",
    cwd,
    tool_input: { command, run_in_background: background }
  })
}
function blocked(name: string, command: string, offers?: RegExp, cwd = PLAIN): void {
  it(name, () => {
    const verdict = run(command, cwd)
    expectExit(verdict, 2)
    if (offers !== undefined) {
      assert.match(verdict.stderr, offers)
    }
  })
}
function allowed(name: string, command: string, cwd = PLAIN): void {
  it(name, () => {
    expectExit(run(command, cwd), 0)
  })
}

describe("a dev server runs in the background", () => {
  blocked("expo start", "expo start", /run_in_background: true.*\/status/)
  blocked("expo start --clear", "expo start --clear")
  blocked("pnpm start", "pnpm start", /run_in_background: true.*\/status/)
  blocked("pnpm dev", "pnpm dev", /run_in_background: true/)
  blocked("pnpm run dev", "pnpm run dev")
  blocked("pnpm exec expo start", "pnpm exec expo start", /\/status/)
  blocked("pnpm expo start", "pnpm expo start")
  blocked("npx expo start", "npx expo start")
  blocked("pnpm dlx expo start", "pnpm dlx expo start")
  blocked("pnpm --filter app dev", "pnpm --filter app dev")
  blocked("pnpm -F app exec expo start", "pnpm -F app exec expo start")
  it("a backgrounded call passes", () => {
    expectExit(run("pnpm dev", PLAIN, true), 0)
    expectExit(run("pnpm exec expo start", PLAIN, true), 0)
  })
  it("a call that is not backgrounded is refused", () => {
    expectExit(run("pnpm dev", PLAIN, false), 2)
  })
})

describe("a native build leaves Metro to a background run", () => {
  blocked("expo run:ios", "expo run:ios", /--no-bundler/)
  blocked("expo run:android", "expo run:android", /--no-bundler/)
  blocked("pnpm exec expo run:ios --device", "pnpm exec expo run:ios --device")
  blocked("pnpm ios", "pnpm ios", /--no-bundler/)
  blocked("pnpm android", "pnpm android", /--no-bundler/)
  allowed("expo run:ios --no-bundler", "expo run:ios --no-bundler")
  allowed("pnpm ios --no-bundler", "pnpm ios --no-bundler")
  allowed("pnpm run android -- --no-bundler", "pnpm run android -- --no-bundler")
})

describe("a studio is the dev's", () => {
  blocked("drizzle-kit studio", "drizzle-kit studio", /the dev runs it/)
  blocked("pnpm exec drizzle-kit studio", "pnpm exec drizzle-kit studio")
  blocked("pnpm db:studio", "pnpm db:studio", /the dev runs it/)
  allowed("drizzle-kit generate", "drizzle-kit generate")
  allowed("pnpm db:migrate", "pnpm db:migrate")
})

describe("a watcher runs once", () => {
  blocked("vitest --watch", "vitest --watch", /vitest run/)
  blocked("vitest -w", "vitest -w")
  blocked("vitest watch", "vitest watch")
  blocked("vitest --watch=true", "vitest --watch=true")
  blocked("pnpm exec vitest --watch", "pnpm exec vitest --watch")
  blocked("vp test", "vp test", /vp test run/)
  blocked("vp test src/a.test.ts", "vp test src/a.test.ts")
  blocked("tsc -w", "tsc -w", /--noEmit/)
  blocked("tsc --watch", "tsc --watch")
  blocked("pnpm exec tsc --noEmit --watch", "pnpm exec tsc --noEmit --watch")
  blocked("jest --watch", "jest --watch")
  blocked("jest --watchAll", "jest --watchAll")
  allowed("vitest", "vitest")
  allowed("vitest run", "vitest run")
  allowed("vitest run --coverage", "vitest run --coverage")
  allowed("vitest --watch=false", "vitest --watch=false")
  allowed("vp test run", "vp test run")
  allowed("vp check", "vp check")
  allowed("tsc --noEmit", "tsc --noEmit")
  allowed("jest", "jest")
  allowed("jest --watchAll=false", "jest --watchAll=false")
  allowed("jest --watch=false", "jest --watch=false")
})

describe("git runs without a prompt or an editor", () => {
  blocked("git rebase -i", "git rebase -i HEAD~3", /GIT_SEQUENCE_EDITOR/)
  blocked("git rebase --interactive", "git rebase --interactive main")
  blocked("git -C app rebase -i", "git -C app rebase -i main")
  blocked("git add -i", "git add -i", /by name/)
  blocked("git add -p", "git add -p")
  blocked("git add --patch", "git add --patch file")
  blocked("git commit", "git commit", /-m/)
  blocked("git commit --amend", "git commit --amend")
  blocked("git commit -a", "git commit -a")
  blocked("git commit -S", "git commit -S")
  allowed("git rebase main", "git rebase main")
  allowed("git rebase --continue", "git rebase --continue")
  allowed("git rebase -i behind GIT_SEQUENCE_EDITOR", "GIT_SEQUENCE_EDITOR=true git rebase -i HEAD~3")
  allowed("git add by name", "git add a.txt")
  allowed("git add -u", "git add -u")
  allowed("git commit -m", 'git commit -m "feat: a thing"')
  allowed("git commit -am", 'git commit -am "feat: a thing"')
  allowed("git commit --message", 'git commit --message "feat: a thing"')
  allowed("git commit -F", "git commit -F msg.txt")
  allowed("git commit -F -", "git commit -F - <<'EOF'\nfeat: a thing\nEOF")
  allowed("git commit --no-edit", "git commit --amend --no-edit")
  allowed("git commit behind a message in a heredoc", "git commit -m \"$(cat <<'EOF'\nfeat: a thing\nEOF\n)\"")
  allowed("git commit behind GIT_EDITOR", "GIT_EDITOR=true git commit --amend")
  allowed("git status", "git status")
})

describe("a refused command is found behind what hides it", () => {
  blocked("env", "env CI=1 pnpm dev")
  blocked("sudo", "sudo vitest --watch")
  blocked("timeout", "timeout 600 pnpm dev")
  blocked("bash -c", 'bash -c "pnpm dev"')
  blocked("eval", 'eval "expo start"')
  blocked("rtk", "rtk pnpm dev")
  blocked("rtk run", 'rtk run "vitest --watch"')
  blocked("a subshell", "(cd app && pnpm dev)")
  blocked("a substitution", "echo $(pnpm dev)")
  blocked("a redirect", "pnpm dev > dev.log 2>&1")
  blocked("a compound command", "pnpm i && pnpm start")
  blocked("a pipe", "pnpm dev | cat")
  blocked("a second line", "echo up\npnpm dev")
  blocked("a continuation line", "pnpm \\\n  dev")
  blocked("a path", "/usr/local/bin/vitest --watch")
})

describe("a mention is no run", () => {
  allowed("a commit message", 'git commit -m "npm start"')
  allowed("a commit message naming a dev server", 'git commit -m "docs: pnpm dev serves on 8081"')
  allowed("grep", 'grep "expo start" README.md')
  allowed("echo", 'echo "pnpm dev"')
  allowed("a heredoc body", "cat <<EOF\npnpm dev\nvitest --watch\nEOF")
  allowed("a quoted separator", 'echo "a; pnpm dev"')
  allowed("a script that is no word of the list", "pnpm build")
  allowed("a package named dev", "pnpm add dev")
  allowed("a file named start", "cat start")
  allowed("pnpm install", "pnpm install")
  allowed("ls", "ls -la")
})

describe("a repository adds rows under guardrails.neverEnding", () => {
  blocked("its own row", "pnpm storybook", /pnpm build-storybook/, OWN)
  blocked("its row behind run", "pnpm run storybook", /pnpm build-storybook/, OWN)
  blocked("its row behind options", "pnpm --filter ui storybook --port 6006", /pnpm build-storybook/, OWN)
  blocked("a row with no instead offers the background", "tail -f app.log", /run_in_background: true/, OWN)
  blocked("the built-in rows still hold", "pnpm dev", /run_in_background/, OWN)
  allowed("a command no row names", "pnpm build-storybook", OWN)
  allowed("another repository does not have the row", "pnpm storybook", PLAIN)
  allowed("a row of the same prefix word", "pnpm storybook-docs", OWN)
  blocked("a committed row holds beside a local file that drops it", "pnpm storybook", undefined, DROPPED)
  blocked(
    "a row of the repository found from a folder inside it",
    "pnpm storybook",
    /build-storybook/,
    join(OWN, "src")
  )
  it("a backgrounded row passes", () => {
    expectExit(run("pnpm storybook", OWN, true), 0)
  })
})

describe("a call the guard cannot judge passes", () => {
  it("an empty payload", () => {
    expectExit(runHook("block-never-ending", ""), 0)
  })
  it("a call with no command", () => {
    expectExit(runHook("block-never-ending", { tool_name: "Bash", tool_input: {} }), 0)
  })
})
