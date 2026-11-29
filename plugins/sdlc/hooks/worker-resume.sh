#!/bin/bash
# UserPromptSubmit hook: runs `dw-sdlc worker resume` in a herdr terminal, which clears a resumed Worker's
# done or park verdict; its line reaches the session as context. Always exits 0, since exit 2 would reject
# the dev's message.
[[ -n "${HC_TERMINAL_ID:-}" ]] || exit 0
bin="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/dw-sdlc/src/cli.ts"
out="$(node "$bin" worker resume 2>&1)"
[[ -z "$out" ]] || printf '%s\n' "$out"
exit 0
