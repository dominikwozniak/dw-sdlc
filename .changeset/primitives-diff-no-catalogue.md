---
"dw-sdlc": minor
---

`primitives --diff` in a repository with no Primitives catalogue exits 0 and prints nothing, with and without `--json`: no catalogue, no block. Exit 2 stays for an unreadable or invalid catalogue and for a `--root` that names no directory, and `primitives --paths` with no catalogue still exits 2 with "create it".
