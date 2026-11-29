---
"dw-sdlc": minor
---

`worker start` marks the ticket, agrees with its Brief and counts the Workers in flight itself. `--ticket <source>` sets the label `dw-sdlc.ticket=<source>` on the Worker's terminal as it starts, `#12` or the path of a spec or Brief file. The model and effort come from the Brief's last `Model and effort:` line, `worker.model` and `worker.effort` when it has none, and `--model` and `--effort` override each its own value; a line naming no model or no effort is exit 2. The limit of three counts the Workers whose terminal is live and whose `dw-sdlc.verdict` label reads neither `done` nor `park`, so the Lead passes `--max-workers` only on the dev's word to raise the three. Exit 1 carries `next`, `hc read <address> --lines 60` and then "tell the dev; never send the Brief again or start the Worker twice", at the end of the plain line and under `--json`.
