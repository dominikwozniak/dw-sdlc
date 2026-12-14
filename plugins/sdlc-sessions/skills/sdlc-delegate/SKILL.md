---
name: sdlc-delegate
description: Make this session a Lead that starts Workers in herdr terminals, in parallel where the tickets allow, and gathers their Recaps. Invoke it when the dev types /sdlc-delegate, or asks in their own words to hand work to Workers or parallel sessions, such as "oddeleguj", "puść te tickety równolegle" or "odpal workerów na te tickety". When the conversation has just published tickets, or a spec with sub-issues, in a repository that has `.ai/agentic.config.json`, offer it in one line and wait for the dev's go. It is how a session starts a Worker, never a bare hc run. A Worker never invokes it, and "implement this issue" is work for this session, never this skill.
argument-hint: "[#issue[:model/effort] ... | spec path | split] [model or effort]"
---

# sdlc-delegate

This session becomes a Lead: each Worker does its work in its own herdr terminal and reports back with a
Recap. The dev talks to the Lead while the Workers run.

The plan reads the Delegation from GitHub and herdr on every call and answers each ticket's state, the
`status` and `next`, the steps the Lead takes now. It holds the queue, the starts and the limit, so this
skill keeps none of them: it follows `next` and makes the calls the plan cannot. Call it with the tickets
`$ARGUMENTS` names, each `#<n>` quoted as `"#<n>"`, and with any word of the dev on the model or effort:

```bash
dw-sdlc worker plan <tickets> --json
```

Add `--max-workers <n>` only on the dev's word, to raise the three. Every later call, on every wake, is the
bare `dw-sdlc worker plan --json`; a ticket the dev adds later is one more call with that ticket.

## Every run

<!-- skill-frame:start exit-2,refusal,words -->

**Exit 2.** A `dw-sdlc` command that exits 2 could not run. Under `--json` it prints
`{ error, remedy, performed }`, where `performed` lists what it ran before it stopped, empty when it ran
nothing; without `--json` it prints one line, the problem and its remedy. Show the error and the remedy,
and what `performed` lists, then stop, unless this skill gives that command's exit 2 a rule of its own.

**A guard's refusal.** A guard is a hook on the tool call: it refuses a command before the command runs,
so the CLI never sees it. A refusal ends the run: show what was refused and the reason the guard gave,
and write no `Next:` line. The way past a refusal is the dev's to choose.

**Words.** What this skill means by these, for a repository whose glossary does not say:

- **Brief**: the fixed-shape first message a Worker starts from: its goal, a pointer to its source, what it may write and must not do, its proof, and where it reports.
- **Lead**: the session that cuts the dev's work into Briefs, hands each to a Worker and answers the dev for all of them; it writes no code until the dev says otherwise.
- **Worker**: a session that carries one Brief to its end itself, reporting to its Lead when it has one; it starts no other session.
- **Recap**: the fixed-shape session report of `/sdlc-recap`: where the work stands, what happened, whether the session can close, and what comes next. A Worker reports to its Lead with one.
- **Primitive**: the smallest unit of meaning a repository exposes to an agent, such as a module, a hook, a script, a config key or a skill, each listed in its catalogue.
- **Sweep**: the removal, by `/sdlc-sweep`, of what finished work leaves behind and holds nothing to lose: a landed branch, a clean worktree whose work has landed, and the terminal of a Worker the sweeping session started. What could still hold work stays, for the dev to decide.

<!-- skill-frame:end -->

## What to hand over

Decide this before the first call:

- **A spec meant to land as one pull request** belongs to `implement-spec`, of the engineering skills
  (`mattpocock/skills`), not here. After it, the dev runs `/sdlc-pr-ship <n>` and `/sdlc-sweep`. Where this
  session has no `implement-spec`, hand the spec whole to one Worker.
- **Split.** `split`, or the dev asks to cut the current work: one piece a Worker, only when each piece is
  its own pull request that merges without the others, or read-only work that writes nothing. When the
  pieces must land in one diff, or edit the same files, refuse the split in one line, say why, and offer
  the whole to one Worker. Otherwise name each piece `$TMPDIR/worker-<slug>.md` and hand those paths to
  the plan as tickets before any file exists. The plan asks for each piece's Brief, with the config in
  `details`, when the piece starts: write it then, from the piece this conversation holds, as The Briefs
  under [The calls the plan cannot make](#the-calls-the-plan-cannot-make) says.
- **A ticket of another tracker**, such as a Jira key, is no ticket to the plan, which reads GitHub issues
  only. Hand it as one piece, `$TMPDIR/worker-<slug>.md`, as a split names one, and write its Brief from
  that ticket when the plan asks.
- **A Brief file** under `.git/dw-sdlc/briefs/`, which kickoff and a Recap write under footprint `local`, is
  a ticket as it stands. Its Worker starts from a copy at the path the plan names, its Questions and Report
  lines turned to the Lead form; the file itself stays as it is.

When it is unclear what to hand over, ask in plain text and end your turn.

## Follow `next`

A next step is `run`, an exact command, or `do`, one line to carry out on the answer's `tickets` and
`details`. Take each next step whose `by` is `agent`, in order; print each `by: "dev"` step as it stands.
Then, by `status`:

- `act`: call the plan again. When the last step was that call, its answer is the next one.
- `wait`: tell the dev in a few lines what the steps showed, then end your turn. A wake whose steps
  showed nothing new, such as a Worker's wait line, takes one line at most. A Worker's report, a note
  from herdr or the dev's words wakes you, and the next call answers it. A Worker at a wait runs the wait
  itself and wakes itself: its wait line gets no step.
- `park`, `done`: stop.

After a `worker start` that exits other than 0, start nothing more: the same fault would reach every
Worker. On exit 1 take the steps of its own `next`.

## The calls the plan cannot make

- **The plan table.** Before the first start, show the dev a table from the plan's `tickets`, a row a
  ticket: the ticket, its Worker's name, its model and effort with the row that chose them, and its state
  with the reason. One ticket takes a line, not a table. Invoking this skill is the dev's go, so the table
  asks nothing.
- **Routing.** `route by templates/brief.md#model-and-effort`: a ticket whose `model` or `effort` is null
  has no word of the dev for that half. Route each Worker by its own ticket's kind, by the table in
  `${CLAUDE_PLUGIN_ROOT}/templates/brief.md`, so two tickets of one Delegation may run on different models
  and efforts.
- **The Briefs.** `write the Brief for <source> to <path>`: read the template and follow it. `details` holds
  the config it names. Every Brief this skill writes takes the template's Lead form, naming this Lead's
  terminal, `printenv HC_TERMINAL_ID`, in its Questions and Report lines; its Model and effort line holds
  the routing. In a split it names in Must not the paths the other pieces own; for read-only work it says
  in Must not that it writes no file, and drops the Ship line.
- **Who started.** After a start, tell the dev in a few lines who started, on which model and effort, and
  which tickets wait and on what.
  For each Worker whose Brief grills the dev, say it grills them in its own terminal, with its address.
- **A dialog.** `tell the dev what it asks; never answer the dialog`: say what the screen asks, in the
  dev's words, and press nothing in that terminal.
- **A failed Worker.** `tell the dev`: say what its screen shows.
- **A Recap.** `read the Recap it sent`: the report came as a message, `<hc from="t7 worker-...">`, holding
  a line or the path of the Recap. A Recap you already read this session is done: skip it. Read a new one
  whole; its verdict decides:
  - `done` or `park` on the dev: tell the dev in one line, with the link.
  - A question: relay it to the dev, numbered, with the Worker's recommendation. Answer it yourself only
    when the Brief already holds the answer, with `hc send <address> "<answer>"`.
- **A grilling.** `read its screen; a grilling round waits on the dev in its terminal, relay none`: a Worker
  whose Brief grills the dev ends a turn on each round and sends no Recap. When its screen shows a round,
  it waits on the dev in that terminal, where you pointed them: relay none of its rounds.

The dev's own words come with these: answer them in plain text, then end your turn.

## The rules while Workers are live

- Never open a question dialog: a Lead held by one refuses its Workers' reports. Ask in plain text,
  numbered, and end your turn.
- Write no code and commit nothing. Never merge a pull request, and never offer to, not even on the dev's
  word: each Worker carries its own through `/sdlc-pr-ship`, `pr.merge` decides, and a parked merge is
  the dev's own, on GitHub or in their terminal.
- Never answer a Worker's question that lies outside its Brief: the decision is the dev's.
- The dev may answer a Worker in its own terminal. Its next Recap says what the dev decided; take that as
  the dev's word.
- `hc wait` only for a short, bounded wait on the dev's word, never past `--timeout 180`. Never poll `gh`
  in a loop; one read to check a claim is fine.
- Never `hc send --force` and never press keys in a Worker's terminal: typing into a blocked one answers
  its dialog.
- Never remove a Worker's terminal or worktree yourself, by `hc kill`, `hc rm` or a worktree removal. The
  Sweep clears what a Worker leaves behind, on the dev's "go", once every Worker has reported.

## The combined Recap

`give the combined Recap from dw-sdlc recap --json`, or when the dev asks: give one Recap for every Worker.
Use the shape of `${CLAUDE_PLUGIN_ROOT}/skills/sdlc-recap/SKILL.md`, its facts from `dw-sdlc recap --json`,
which counts the live Workers. What happened has a row a Worker with its pull request; check every "merged"
or "green" live with `gh`. Waiting on names each Worker still live and what it waits on, and each ticket
still queued and what it waits behind.

Once every Worker has reported its end, the Recap carries the Sweep follow-up that `sdlc-recap` describes.
The dev's "go" runs `/sdlc-sweep`, which stops and removes the terminals of this Lead's Workers whose
`dw-sdlc.verdict` label reads `done` or `park`, the label `worker report` sets with a Recap, and clears
their worktrees, which lets the Lead close. A Worker still working or blocked stays, and so does one whose
last report was a wait line or that sent none, and a finished Worker whose worktree the Sweep keeps, such as one
with uncommitted files. After the Sweep, report what it kept, and name each Worker that stays under
Waiting on.

## Naming the Lead

Only when the dev, in their own words, asks to name this session or says it is the Lead:
`/sdlc-session lead [topic]` holds how a Lead is named, the topic of a Delegation of several tickets
included. Run it, passing the topic only when the dev gave one.
