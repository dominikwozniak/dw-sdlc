#!/bin/bash
# Refuses a command that never exits on its own in the foreground: README.md#never-ending-commands. A
# call with `run_in_background: true` passes; the refusal names the command that returns instead. A
# guardrail against agent habit, not a security boundary.
set -uo pipefail
source "${BASH_SOURCE[0]%/*}/lib.sh"

guard_read_payload "$@" || exit 0
[[ -n "$GUARD_COMMAND" ]] || exit 0
[[ "$GUARD_BACKGROUND" == true ]] && exit 0

# The options of pnpm and npx that take their value as the next word, before the command.
VALUE_OPTIONS=" --filter -F --dir -C --package -p "
# The letters of git's flags that take no value: `-ip`, `-pu`, `-iv` read as flags, `-Xignore-space` does not.
GIT_FLAGS='[ipAuvnNfqk]'
SEGMENT=""
TOOL=""
ARGS=()
# Where TOOL comes from: `script` a package.json script, `bin` a binary a runner started, `either` a bare
# `pnpm <word>` that is both, `direct` a command typed as it is. Only the first two name a script.
FROM=direct

# refuse <what> <offer> — the refusal, naming what returns instead.
refuse() {
  guard_block "'$GUARD_COMMAND' $1 and never exits on its own, so in the foreground it holds this session until the call times out. $2"
}

# A background run returns at once: the way to run a server, and the one the message names first.
BACKGROUND="Run it with run_in_background: true."

# drop_redirects — WORDS without the shell's redirects, `2>&1` and `> out` with its target.
drop_redirects() {
  local word skip=0 kept=()
  for word in "${WORDS[@]+"${WORDS[@]}"}"; do
    if ((skip)); then
      skip=0
      continue
    fi
    if [[ "$word" =~ $GUARD_REDIRECT ]]; then
      [[ "$word" =~ $GUARD_REDIRECT_ALONE ]] && skip=1
      continue
    fi
    kept+=("$word")
  done
  WORDS=("${kept[@]+"${kept[@]}"}")
}

# normalize — TOOL, ARGS and FROM of WORDS, a runner's own words (`pnpm --filter app exec`, `npx -y`)
# off, so `pnpm exec expo start`, `npx expo start` and `expo start` read alike.
normalize() {
  local i=1
  TOOL="${WORDS[0]-}"
  ARGS=()
  FROM=direct
  case "$TOOL" in
    pnpm | npx | bunx) ;;
    *)
      ARGS=("${WORDS[@]:1}")
      return 0
      ;;
  esac
  [[ "$TOOL" == pnpm ]] && FROM=either || FROM=bin
  i=$(skip_options "$i")
  if [[ "$TOOL" == pnpm ]]; then
    case "${WORDS[i]-}" in
      run | run-script)
        FROM=script
        i=$(skip_options $((i + 1)))
        ;;
      exec | dlx | x)
        FROM=bin
        i=$(skip_options $((i + 1)))
        ;;
    esac
  fi
  TOOL="${WORDS[i]-}"
  ARGS=("${WORDS[@]:i+1}")
  return 0
}

# skip_options <index> — the index of the first word of WORDS from there that is no option.
skip_options() {
  local i=$1 n=${#WORDS[@]}
  while ((i < n)) && [[ "${WORDS[i]}" == -* ]]; do
    [[ "$VALUE_OPTIONS" == *" ${WORDS[i]} "* ]] && i=$((i + 1))
    i=$((i + 1))
  done
  printf '%s' "$i"
}

# has_arg <word>… — 0 when ARGS hold one of the words as a whole word.
has_arg() {
  local arg word
  for arg in "${ARGS[@]+"${ARGS[@]}"}"; do
    for word in "$@"; do
      [[ "$arg" == "$word" ]] && return 0
    done
  done
  return 1
}

# flag_on <flag> — 0 when ARGS carry the flag switched on: bare or `=true`, not `=false`, `=0` or `false`.
flag_on() {
  local i=0 n=${#ARGS[@]} arg
  while ((i < n)); do
    arg="${ARGS[i]}"
    case "$arg" in
      "$1") [[ "${ARGS[i + 1]-}" == false ]] || return 0 ;;
      "$1="*) [[ "${arg#*=}" == false || "${arg#*=}" == 0 ]] || return 0 ;;
    esac
    i=$((i + 1))
  done
  return 1
}

# first_arg — the first word of ARGS that is no option, the subcommand.
first_arg() {
  local arg
  for arg in "${ARGS[@]+"${ARGS[@]}"}"; do
    [[ "$arg" == -* ]] || {
      printf '%s' "$arg"
      return 0
    }
  done
}

# cluster_has <letters> — 0 when a word of ARGS is a cluster of git's flags, `-i` or `-ip`, holding one of
# the letters.
cluster_has() {
  local arg
  for arg in "${ARGS[@]+"${ARGS[@]}"}"; do
    [[ "$arg" =~ ^-${GIT_FLAGS}+$ && "$arg" == *[$1]* ]] && return 0
  done
  return 1
}

# check_git — refuses a git command that waits for an editor or a prompt: an interactive rebase or add, a
# commit with no message. A repository that sets its own editor for the call, GIT_EDITOR=true, keeps its way.
check_git() {
  guard_git_verb_words || return 0
  ARGS=("${WORDS[@]:WORD_INDEX}")
  [[ "$SEGMENT" == *GIT_EDITOR=* || "$SEGMENT" == *GIT_SEQUENCE_EDITOR=* || "$SEGMENT" == *core.editor* ]] && return 0
  case "$GUARD_GIT_VERB" in
    rebase)
      if has_arg -i --interactive || cluster_has i; then
        refuse "opens an interactive rebase, an editor," "Rebase without -i, or set GIT_SEQUENCE_EDITOR to a script that writes the todo list."
      fi
      ;;
    add)
      if has_arg -i -p --interactive --patch || cluster_has ip; then
        refuse "opens an interactive prompt," "Stage the files by name: git add <file>…."
      fi
      ;;
    commit)
      local arg
      for arg in "${ARGS[@]+"${ARGS[@]}"}"; do
        case "$arg" in
          --message | --message=* | --file | --file=* | --reuse-message | --reuse-message=* | --no-edit | --fixup | --fixup=*) return 0 ;;
          --*) ;;
          -*[mFC] | -*[mFC]?*) [[ "$arg" =~ ^-[A-Za-z]*[mFC] ]] && return 0 ;;
        esac
      done
      refuse "opens an editor for the message," "Give the message: git commit -m \"<subject>\", -F <file>, or --no-edit to keep the last one."
      ;;
  esac
  return 0
}

# check_builtin — refuses TOOL and ARGS when they are on the built-in list; FROM tells whether TOOL may be a
# script of package.json.
check_builtin() {
  local script=0 sub
  [[ "$FROM" == script || "$FROM" == either ]] && script=1
  if ((script)); then
    case "$TOOL" in
      start | dev)
        refuse "starts a dev server" "$BACKGROUND Then poll its /status."
        ;;
      ios | android)
        has_arg --no-bundler || refuse "builds the app and then keeps Metro running" "Run it with --no-bundler: $TOOL, then pnpm start in the background."
        ;;
      db:studio)
        refuse "opens a database studio" "Nothing returns it to an agent: the dev runs it."
        ;;
    esac
  fi
  [[ "$FROM" == script ]] && return 0
  sub=$(first_arg)
  case "$TOOL" in
    expo)
      case "$sub" in
        start) refuse "starts Metro" "$BACKGROUND Then poll its /status." ;;
        run:ios | run:android)
          has_arg --no-bundler || refuse "builds the app and then keeps Metro running" "Run expo $sub --no-bundler, and start Metro in the background."
          ;;
      esac
      ;;
    drizzle-kit)
      [[ "$sub" == studio ]] && refuse "opens a database studio" "Nothing returns it to an agent: the dev runs it."
      ;;
    vitest)
      [[ "$sub" == run ]] && return 0
      if [[ "$sub" == watch ]] || flag_on --watch || has_arg -w; then
        refuse "watches files" "Run it once: vitest run."
      fi
      ;;
    vp)
      if [[ "$sub" == test ]]; then
        has_arg run --run && return 0
        flag_on --watch || refuse "watches files" "Run it once: vp test run."
      fi
      ;;
    tsc)
      if flag_on --watch || has_arg -w; then
        refuse "watches files" "Check once, without --watch: tsc --noEmit."
      fi
      ;;
    jest)
      if flag_on --watch || flag_on --watchAll; then
        refuse "watches files" "Run it once, without --watch and --watchAll."
      fi
      ;;
  esac
  return 0
}

# names_rows <dir> — 0 when a config file of <dir> holds the word neverEnding.
names_rows() {
  local file
  for file in "$1/$GUARD_COMMITTED_FILE" "$1/$GUARD_LOCAL_FILE"; do
    [[ -f "$file" && "$(<"$file")" == *neverEnding* ]] && return 0
  done
  return 1
}

# config_names_rows — 0 when a config file at the working directory or above it, or in the main checkout of
# a linked worktree, holds the word neverEnding. Resolving the config costs about a second, which every
# Bash call would pay for a list most repositories leave empty; a file that names no row skips it.
config_names_rows() {
  local dir="$GUARD_CWD" link
  while [[ -n "$dir" ]]; do
    names_rows "$dir" && return 0
    if [[ -f "$dir/.git" ]]; then
      link=$(<"$dir/.git")
      link=${link#gitdir: }
      [[ "$link" == */.git/worktrees/* ]] && names_rows "${link%%/.git/worktrees/*}" && return 0
    fi
    dir=${dir%/*}
  done
  return 1
}

# CONFIG_ROWS: the repository's own rows, `command` and `instead` joined by \001, read once and only when
# a command is judged: the built-in list needs no config.
CONFIG_ROWS=()
ROWS_LOADED=0
load_rows() {
  local row
  ((ROWS_LOADED)) && return 0
  ROWS_LOADED=1
  config_names_rows || return 0
  guard_config_load "$GUARD_CWD" || return 0
  while IFS= read -r row; do
    [[ -n "$row" ]] && CONFIG_ROWS+=("$row")
  done < <(jq -r '.guardrails.neverEnding[]? | [.command, (.instead // "")] | join("\u0001")' <<<"$GUARD_CONFIG")
  return 0
}

# check_config — refuses WORDS that start with the words of a row of guardrails.neverEnding, as typed or as
# TOOL and ARGS leave them, behind `pnpm`'s `run`, `exec` and options.
check_config() {
  local row command instead words candidate="${WORDS[*]}" via="$TOOL ${ARGS[*]+"${ARGS[*]}"}"
  load_rows
  for row in "${CONFIG_ROWS[@]+"${CONFIG_ROWS[@]}"}"; do
    command=${row%%$'\001'*}
    instead=${row#*$'\001'}
    set -f
    words=($command)
    set +f
    command="${words[*]}"
    via=${via% }
    if [[ "$candidate" == "$command" || "$candidate" == "$command "* || "$via" == "$command" || "$via" == "$command "* ||
      "pnpm $via" == "$command" || "pnpm $via" == "$command "* ]]; then
      refuse "is on this repository's never-ending list (guardrails.neverEnding)" "${instead:-$BACKGROUND}"
    fi
  done
  return 0
}

# Alone on the payload the guard gets the command as typed: a heredoc body is a file, not a command, and
# a line ending in a backslash runs joined to the next.
SCAN=$(printf '%s\n' "$GUARD_COMMAND" | guard_strip_heredocs | guard_join_continuations)
while IFS= read -r segment; do
  SEGMENT="$segment"
  guard_read_words "$segment"
  guard_unwrap_words
  drop_redirects
  [[ ${#WORDS[@]} -gt 0 ]] || continue
  check_git
  normalize
  check_builtin
  check_config
done < <(guard_segments "$(guard_mask_quoted_separators "$SCAN")")

exit 0
