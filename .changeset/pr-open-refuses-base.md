---
"dw-sdlc": patch
---

`pr open` exits 2 before its first write on the base or a protected branch, so it never pushes local commits to one. It refuses to rename one with `--branch` too.
