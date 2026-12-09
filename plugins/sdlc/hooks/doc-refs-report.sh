#!/bin/bash
# PostToolUse Bash|Edit|Write|MultiEdit — reports a doc reference the call broke: README.md#doc-references.
# Never blocks: exit 0 always, findings go back as additionalContext, every other case is silent.
set -uo pipefail
source "${BASH_SOURCE[0]%/*}/lib.sh"

# stdin is read in full before any early exit, so the writer is never left with SIGPIPE.
guard_read_payload "$@" || exit 0
command -v dw-sdlc >/dev/null 2>&1 || exit 0

MAX_LINES=20
CHECKS=(markdown-refs agents-map)
MOVES_OR_DELETES='(^|[^[:alnum:]_./-])(mv|rm|rmdir)([[:space:]]|$)'

case "$GUARD_TOOL" in
  Bash) [[ "$GUARD_COMMAND" =~ $MOVES_OR_DELETES ]] || exit 0 ;;
  Edit | Write | MultiEdit) [[ "$GUARD_FILE_PATH" == *.md ]] || exit 0 ;;
  *) exit 0 ;;
esac

guard_config_load "$GUARD_CWD" || exit 0
[[ "$GUARD_CONFIG_HAS_LAYER" == 1 ]] || exit 0

report=""
for name in "${CHECKS[@]}"; do
  # On when gate.checks sets it to true or to an options object; false or unset is off.
  jq -e --arg name "$name" '.gate.checks[$name] | . != null and . != false' <<<"$GUARD_CONFIG" >/dev/null 2>&1 || continue
  out=$(dw-sdlc check "$name" --json --root "$GUARD_CONFIG_ROOT" 2>/dev/null)
  lines=$(jq -r --arg name "$name" '.failures[]? | select(.file != null) | "dw-sdlc check \($name): \(.file)\(if .line != null then ":\(.line)" else "" end): \(.message)"' <<<"$out" 2>/dev/null) || continue
  [[ -n "$lines" ]] && report+="${report:+$'\n'}$lines"
done
[[ -n "$report" ]] || exit 0

total=$(grep -c '' <<<"$report")
if [[ "$total" -gt "$MAX_LINES" ]]; then
  report="$(head -n "$MAX_LINES" <<<"$report")"$'\n'"dw-sdlc: $((total - MAX_LINES)) more; run dw-sdlc check <name> for all"
fi

jq -n --arg context "$report" '{hookSpecificOutput: {hookEventName: "PostToolUse", additionalContext: $context}}'
exit 0
