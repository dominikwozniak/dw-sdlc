---
name: sdlc-doctor
description: Check this machine and repository for the sdlc plugin. Read-only.
argument-hint: "[repository path]"
disable-model-invocation: true
---

# sdlc-doctor

Run the doctor from the repository's root and show its lines as they are. With a path in
`$ARGUMENTS`, add `--root <path>` to diagnose that repository instead.

```bash
dw-sdlc doctor
```

It installs nothing and exits 1 on a FAIL. Each WARN and FAIL names its remedy; run one only when the
user asks for it. A `package` line that starts with `drift:` means the plugin's hooks and skills run
another `dw-sdlc` than the repository's Gate; the line names the update that brings the two in step.
The `bin` line holds the `dw-sdlc` that a bare command runs against the plugin's `bin/dw-sdlc`; a WARN
means another one comes first on PATH, such as a global install, so a skill runs other code than the
plugin ships. The remedy: remove the global one, or update it to the plugin's version.
The `sessions` line reports whether the optional `sdlc-sessions` plugin is enabled.
The `hc` line reports whether herdr's `hc`, which a Lead starts its Workers through, is on the agent's
PATH: PASS with its path; when absent, a WARN with `sdlc-sessions` enabled and INFO without it. It never
fails; to run Workers, install herdr.

## The answer

End with this section, in this order:

1. The outcome in one sentence: how many PASS, WARN and FAIL lines the doctor printed; an INFO line
   counts as none.
2. The doctor's lines, as it printed them.
3. `Next: <command>` in a code span as the last line, the dev's command and never run by this skill. The
   closed list:
   - a FAIL: the remedy the first FAIL line names;
   - no FAIL: no line.

Write the `Next:` line only when the dev invoked the skill. Run from a Brief, or called by another skill,
write none.
