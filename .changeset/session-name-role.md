---
"dw-sdlc": minor
---

`dw-sdlc session name <topic> --role lead|worker [--json]` builds the session's name from a topic: lowercase, the `lead-` or `worker-` prefix added when the topic lacks it, cut to 32 characters; a topic with a character outside `a-z`, `0-9`, `-` and `_` is exit 2. It reads the name herdr holds with `hc get`, and renames only when that differs. The answer carries `details.name`, `details.previous` (`null` for none) and `details.renamed` (`false` when herdr already held the name), and a `next` step for the agent, which the plain line ends with. `session ls` and the refusal outside herdr stay.
