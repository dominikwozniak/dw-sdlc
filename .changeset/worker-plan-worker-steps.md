---
"dw-sdlc": minor
---

`dw-sdlc worker plan` hands the Lead a step for each Worker that needs one, at `wait`, `park` and `done`, never at `act`, in the order `hc ls` lists the Workers, each `do` step opening with `<name> (<address>):`. A blocked Worker gets `hc read <address> --lines 40`, then "tell the dev what it asks; never answer the dialog". One in `error`, or finished before a verdict of `done` or `park`, a `wait` line included, gets the same read, then "tell the dev". A live Worker whose turn ended (`done` or `idle`) with a `dw-sdlc.verdict` other than `wait` gets "read the Recap it sent", on every call while its terminal lives. A verdict of `wait` gets no step, as the Worker runs its wait and wakes itself. A turn that ended with no report gets "read its screen; a grilling round waits on the dev in its terminal, relay none". At `done` these come before the combined Recap and the Sweep. `--help` states each step.
