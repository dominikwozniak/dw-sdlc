#!/bin/bash
# Refuses an Edit, Write, MultiEdit or NotebookEdit of a file a guardrails.immutablePaths glob names that
# exists on origin's default branch, by README.md#guards. Local objects only: as fresh as the last
# `git fetch`. Not a security boundary.
set -uo pipefail
source "${BASH_SOURCE[0]%/*}/lib.sh"

guard_read_file_payload block-shipped-edits.sh "Refused: no guard could judge this call; send it without the byte." "$@" || exit 0
case "$GUARD_TOOL" in
  Edit | Write | MultiEdit | NotebookEdit) ;;
  *) exit 0 ;;
esac
[[ -n "$GUARD_FILE_PATH" ]] || exit 0

# The path made absolute and folded, then split at its nearest existing directory: that one is resolved
# through symlinks the way git reports a root, and what lies below it, a file or folders a Write is about
# to create, is appended as typed.
abs=$(guard_normalize_path "$(guard_absolute "$GUARD_FILE_PATH")")
dir="${abs%/*}"
below="${abs##*/}"
while [[ -n "$dir" && ! -d "$dir" ]]; do
  below="${dir##*/}/$below"
  dir="${dir%/*}"
done
dir=$(cd "${dir:-/}" 2>/dev/null && pwd -P) || exit 0
root=$(git -C "$dir" rev-parse --show-toplevel 2>/dev/null) || exit 0
rel="${dir#"$root"}"
rel="${rel#/}"
rel="${rel:+$rel/}$below"

guard_config_load "$dir" || exit 0
globs=$(guard_config_get '.guardrails.immutablePaths | .[]')
[[ -n "$globs" ]] || exit 0

matched=""
while IFS= read -r glob; do
  [[ -n "$glob" ]] || continue
  if guard_glob_matches "$glob" "$rel"; then
    matched="$glob"
    break
  fi
done <<<"$globs"
[[ -n "$matched" ]] || exit 0

# No origin ref to compare with: the file is not known to have shipped.
guard_base_ref "$root" || exit 0
[[ "$(git -C "$root" cat-file -t "$GUARD_BASE_REF:$rel" 2>/dev/null)" == blob ]] || exit 0

guard_block "${GUARD_TOOL:-The tool} touches '$rel', which has shipped: it exists on ${GUARD_BASE_REF#refs/remotes/} and '$matched' in guardrails.immutablePaths names it. A shipped file is never edited; add a new file instead (for a database migration, generate a new one)."
