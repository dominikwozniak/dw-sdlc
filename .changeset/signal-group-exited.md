---
"dw-sdlc": patch
---

Stopping a timed-out tool, or the Gate's running command, no longer fails with `kill EPERM` on macOS when every process of its group has exited but waits to be reaped. That group counts as gone. An `EPERM` from a group with a live process, one of another user, still fails.
