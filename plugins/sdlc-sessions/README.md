# sdlc-sessions

The session skills of [dw-sdlc](../../README.md), beside the [`sdlc`](../sdlc/README.md) plugin that
guards a session. They tell you where a session stands, kick off new work in a session of its own, and
let one session hand tickets to others running in parallel:

- `/sdlc-recap` writes a Recap: where a session stands, in one fixed shape, and whether it can close.
- `/sdlc-kickoff` writes a Brief, the fixed-shape first message of a Worker, a Claude Code session that
  works on one ticket in a worktree of its own, and starts a new Lead to carry it to the end.
- `/sdlc-delegate` makes the session a Lead, a session that starts Workers in herdr terminals and gathers
  their Recaps. herdr is a terminal manager whose `hc` command starts and reads terminals.
- `/sdlc-session` names this herdr session as a Lead or a Worker, or lists the live sessions.

A Brief starts its Worker with `/implement`, and a Lead reads the tickets `/to-tickets` cuts: both are
[Engineering skills](https://github.com/mattpocock/skills), which this plugin runs beside and does not
ship. The decision to ship it apart from `sdlc` is
[ADR 0014](../../docs/adr/0014-session-helpers-ship-as-sdlc-sessions-beside-sdlc.md).

```mermaid
flowchart LR
    T[tickets] --> L[Lead: /sdlc-delegate]
    K[/sdlc-kickoff or a Recap's go/] -- new Lead --> L
    L -- Brief --> W1[Worker]
    L -- Brief --> W2[Worker]
    W1 -- /sdlc-pr-ship --> P1[pull request]
    W2 -- /sdlc-pr-ship --> P2[pull request]
    W1 -- Recap --> L
    W2 -- Recap --> L
    L -- combined Recap --> D[you: go]
    D --> S[/sdlc-sweep/]
```

## Install

The [root README](../../README.md#install) installs it. It lists `sdlc` under `dependencies`, so it brings
the guards too.

| skill            | needs                                                                          |
| ---------------- | ------------------------------------------------------------------------------ |
| `/sdlc-recap`    | nothing; an authenticated `gh` for the pull request and the next session       |
| `/sdlc-kickoff`  | nothing; herdr's `hc` to start the Lead                                        |
| `/sdlc-delegate` | herdr's `hc` on the agent's PATH, and a terminal herdr started                 |
| `/sdlc-session`  | herdr's `hc` and `herdr-app` on the agent's PATH, and a terminal herdr started |

The plugin carries no package of its own: its skills run the bare `dw-sdlc` that `sdlc` puts on the Bash
tool's `PATH`, so both plugins run one version ([ADR 0033](../../docs/adr/0033-one-cli-on-path-for-both-plugins-and-a-skill-frame-copied-into-each-skill.md)).
`/sdlc-doctor` reports the plugin on its `sessions` line, whether it is installed and enabled; its `bin`
line warns when another `dw-sdlc` comes first on `PATH`; and its `hc` line reports herdr.

Each skill carries a copy of the [Skill frame](../../docs/contributing/plugin-internals.md#the-skill-frame):
who invoked it, how its answer ends, what exit 2 and a guard's refusal mean, and the words it glosses.

Each skill calls its `dw-sdlc` command with `--json`, takes the agent's Next steps in order and prints the
dev's. It keeps only the calls the CLI cannot make
([ADR 0035](../../docs/adr/0035-a-skill-follows-its-commands-next-steps-the-cli-holds-every-mechanical-one.md)).

## What it carries

| part             | kind     | runs                                                                     | section                                   |
| ---------------- | -------- | ------------------------------------------------------------------------ | ----------------------------------------- |
| `/sdlc-recap`    | skill    | you type it, or a Brief tells a Worker to end with it                    | [The Recap](#the-recap)                   |
| `/sdlc-kickoff`  | skill    | you type it                                                              | [The kickoff](#the-kickoff)               |
| `/sdlc-delegate` | skill    | you type it or ask in your words; offered after tickets in a set-up repo | [The Lead](#the-lead)                     |
| `/sdlc-session`  | skill    | you type it or ask to name the session                                   | [The session helper](#the-session-helper) |
| `brief.md`       | template | read by every skill that writes a Brief                                  | [The Brief](#the-brief)                   |

## The Recap

`/sdlc-recap` works in any session. Its first line is a verdict in the words of the Ship script's
Actions: `done`, `act` (the agent's turn), `wait` or `park` (the dev's), and one sentence. Each section
after it appears only when it has content:

- what happened, as a table of outcomes with links;
- the decisions taken without the dev;
- numbered questions, each with a recommendation;
- what waits on whom;
- the close line, from `dw-sdlc recap`;
- the follow-ups, each `now`, `issue`, `worker` or `drop`.

```text
park — #420 merged; one follow-up waits on you.

| outcome                               | link |
| the docs read right for a new reader  | #420 |

Can close: yes — merged.
Follow-ups: 1. Sweep: 1 branch — now.
```

One "go" from the dev carries out every recommended follow-up, "go, but 2 issue" changes one, and nothing
runs before it. In the main checkout, when a Sweep would remove anything, the Recap lists a Sweep as a follow-up `now`,
counting the branches, worktrees and terminals. When the
session can close, the Recap ends with [the next session](#the-next-session).

The Recap is written in the conversation's language, links pull requests and issues instead of listing
files, and checks every "merged" or "green" live with `gh`. Its description limits the model to the dev
typing `/sdlc-recap` and a Brief's instruction, so "co dalej?" gets a plain answer.

## `dw-sdlc recap`

The facts a Recap rests on, read-only: the branch and head, uncommitted and unpushed work, a paused git
operation, the branch's pull request and its Action, a linked worktree, the live Workers in herdr, and
under `candidates` the next session's candidates. `dw-sdlc recap --help` says
what each one counts.

Exit 0 means the session can be closed, 1 that it cannot, and 2 that the command cannot run. Under
`close`, the `--json` document gives the `verdict`, the `line` a Recap quotes and every reason, each with
`blocks`.

Every reason, what blocks and why it leans to "no" are in [the close verdict](../../docs/contributing/close-verdict.md).

## The next session

`dw-sdlc recap` lists the `candidates`: open issues labelled `ready-for-agent`, with no assignee and no open
blocker. The skill picks one, since only the session knows the topic it worked on. A Recap a Brief asks for
leaves the section out: a Worker's Lead names what comes next.

Nothing starts before the dev's "go", and "go, but #<m>" starts another candidate. "go" runs the
follow-ups first, filing each `worker` follow-up as an issue with a Brief as its body, then starts one
Lead for the candidate and those issues, the candidate first:

```bash
dw-sdlc lead start "#<n>" "#<m>" ... [--name <name>] [--dry-run] [--wait <seconds>] [--json]
```

It names the Lead from the first ticket and starts it in a new herdr terminal in the main checkout, its
first message `/sdlc-delegate "#<n>" "#<m>" ...`. `--dry-run` starts nothing and answers whether a Lead can
start; `dw-sdlc lead start --help` gives the rest. A Lead's terminal is no Worker's, so the closing
session's `recap` and Sweep leave it alone.

## The kickoff

`/sdlc-kickoff` takes an issue, a spec, a Recap's follow-up or an idea from the conversation, writes its
Brief and, on the dev's word, kicks the work off in a session of its own. Only the dev invokes it. The
session that kicks work off does not care for it: a new Lead does, so the session can close. Work this
conversation holds, carried on as it is, goes with `/handoff` of the Engineering skills instead.

| word    | what you get                                                                                              | when                                                |
| ------- | --------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| `start` | a new Lead in herdr, `/sdlc-delegate` with the work, which starts the Worker and stays with it to the end | the work starts now                                 |
| `issue` | a new issue with the Brief as its body, started later with `/implement #N`                                | the work waits                                      |
| `line`  | `worker.command` with `--worktree`, `--model`, `--effort` and the Brief, to paste into a new terminal     | outside herdr, in a Worker, or in a linked worktree |

An idea or a follow-up with nothing filed is filed as an issue before the Lead starts, so the Lead reads it
as one.

Work that needs a grilling, its source holding open questions for the dev or the dev asking for one, takes
the same three ways. Its Brief tells the Worker to grill the dev in its own terminal with
`/grill-with-docs` before any code, and its Lead points the dev at that terminal once. A Worker carries one
pull request, so work that may land as several starts another way: grill it and cut it with `/to-tickets`
in the session that holds it, then kick off the tickets.

## The Brief

`templates/brief.md` holds what every Brief shares: its fields, the model and effort table and the new
Lead. The Worker's name and the start line come from `dw-sdlc worker line`. A Brief is in English and points at its source. Its kind picks the table's row, never the size of the change; only risk
sets `xhigh` itself, and the dev's word wins. `/sdlc-delegate #12 #13:opus/medium` sets #13 alone.

A Worker carries its pull request through [`/sdlc-pr-ship`](../sdlc/README.md#shipping-a-pull-request),
which it may start because its Brief tells it to; `pr.merge` decides whether it ends merged or parked for
the dev.

## The Lead

`/sdlc-delegate` makes the session a Lead, and is how a session starts a Worker. The dev types it or asks
in their own words; after tickets are published in a repository with `.ai/agentic.config.json`, the
model offers it in one line and waits. It refuses outside herdr, in a Worker (a terminal labelled
`role=worker`) and in a linked worktree.

- **Tickets.** An issue or its open sub-issues, a list of issues, a spec in a file, or a split of the work
  when each piece is its own pull request. Closed tickets and those a triage label keeps for a human are
  skipped. `blockedBy` orders the rest; tickets with no edge between them run in parallel.
- **The plan.** The dev sees it as a table, and the Workers start without a second ask: the first alone,
  the rest once its Brief is delivered. At most three are in flight.
- **Waiting.** The Lead ends its turn while Workers work, so the dev can talk to it. A Worker's report
  wakes it. A Worker at a CI wait runs `pr ship --wait` itself and wakes itself.
- **The end.** Once every Worker has reported and the queue is empty, it gives one combined Recap. The combined
  Recap carries the Sweep follow-up, which removes the Workers' terminals and worktrees on the dev's "go".

While it has live Workers, the Lead:

- opens no question dialog, which would make `hc send` refuse its Workers' reports, and asks in plain text;
- writes no code and never merges: each Worker carries its own pull request through `/sdlc-pr-ship`;
- answers no Worker's question outside the Brief, and relays a parked question to the dev;
- takes the dev's answer given in a Worker's own terminal from that Worker's next Recap;
- removes no Worker's terminal or worktree itself: the Sweep does, on the dev's "go".

The Lead keeps no queue. `dw-sdlc worker plan` reads the Delegation from GitHub and herdr at the start
and on every wake, and the skill follows its `next`
([ADR 0034](../../docs/adr/0034-a-lead-reads-its-delegation-from-github-and-herdr-on-every-wake.md)).

## The session helper

`/sdlc-session` is a helper on demand, never a step of the workflow, and acts on the calling session only.
Ask in your words, such as "rename this session to lead-x" or "this session is the lead", or type it. It
refuses outside herdr.

| subcommand      | what it does                                            | when to use it                                |
| --------------- | ------------------------------------------------------- | --------------------------------------------- |
| `lead [topic]`  | names the session `lead-<topic>`, a Lead                | this session will hand work to Workers        |
| `worker [name]` | names the session `worker-<name>`, a Worker             | you started this session by hand for a ticket |
| `ls`            | lists every live session: role, name, status and folder | you lost track of which terminal is which     |

```text
/sdlc-session lead release-notes
/sdlc-session worker 12-fix-links
/sdlc-session ls
```

With no topic or name it comes from the current work and the answer shows it. `dw-sdlc session name
<topic> --role lead|worker` builds the name: the role's prefix, lowercase, cut to 32 characters. Once `lead` ran, the session
keeps to coordinating, as a habit and no guard: it writes no code and offers `/sdlc-delegate` once tickets
exist. "Do it here" lifts it. The bin, the label and why a label adopts no Workers are in
[the design record](../../docs/specs/session-helper.md).

## Config keys it reads

| key                             | read by                                                           |
| ------------------------------- | ----------------------------------------------------------------- |
| `worker.command`                | `worker line`, `worker start` and `lead start`                    |
| `worker.model`, `worker.effort` | the model and effort a Brief routes a clear spec to               |
| `footprint`                     | under `local`, a Brief file in the place of an issue              |
| `guardrails.protectedBranches`  | `dw-sdlc recap`, for a branch needing no pull request of its own  |
| `pr.merge`                      | whether a Worker's pull request ends merged or parked for the dev |

Each skill's evals, outside `pnpm test` and the Gate, are in [Evals](../../docs/contributing/evals.md).
