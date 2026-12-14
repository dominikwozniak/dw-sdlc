---
"dw-sdlc": patch
---

`worker plan` takes a path ending in `.md` as a ticket before its file exists, so a Lead can hand a piece's Brief path at the first call. A key of another tracker, such as `VER-2681`, is refused with a remedy instead of being read as a model name, and a call that names no ticket stops with `no tickets` instead of parking and setting `dw-sdlc.tickets`.
