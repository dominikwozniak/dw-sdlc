---
"dw-sdlc": minor
---

`dw-sdlc doctor` has a `bin` line: it WARNs when the `dw-sdlc` first on PATH is not the one in the `sdlc` plugin's `bin/`, such as a global install ahead of it, with the remedy to remove the global one or update it to the plugin's version. It never fails. The `sessions` line no longer compares two copies of the package, since `sdlc-sessions` carries none; it still says whether the plugin is enabled.
