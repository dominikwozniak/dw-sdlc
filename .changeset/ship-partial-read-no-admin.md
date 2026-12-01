---
"dw-sdlc": patch
---

`pr ship --without-ci` names the merge at `partial-read` without `--admin`: the read missed a failure or an open thread, so GitHub keeps enforcing its protection and the dev adds `--admin` by hand once they have looked. Every other merge under `--without-ci` keeps `--admin`.
