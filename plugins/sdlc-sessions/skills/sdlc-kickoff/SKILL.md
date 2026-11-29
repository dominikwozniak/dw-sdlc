---
name: sdlc-kickoff
description: Kick off new work in a session of its own. Turn an issue, a spec, a Recap's follow-up or an idea from the conversation into a Brief, then on the dev's word start a new Lead that carries it to the end, file it as an issue, or hand back a start line. Work this conversation holds, carried on as it is, goes with /handoff.
argument-hint: "[#issue | spec path | follow-up | idea] [model or effort]"
disable-model-invocation: true
---

# sdlc-kickoff

The dev wants new work to run in a session of its own, cared for by a session other than this one.
Kickoff writes its Brief and, on the dev's word, starts a new Lead in herdr that hands the Brief's work to a
Worker and stays with it to the end. Caring for the work is the Lead's: this session can close.

## Every run

<!-- skill-frame:start invoker,next,exit-2,refusal,words -->

**Who invoked the skill.** One of three, read from the conversation, since the CLI cannot see it:

- **The dev**, by the slash command or in their own words: the dev reads the answer and takes the next
  step.
- **A Brief**: its lines bound the run, what it may write, what it must not do and where its questions
  and its Recap go. The Worker's Recap carries what comes next.
- **Another skill**, which called this one for a part of its own run: do that part and hand the answer
  back. The caller owns the turn and what comes next, so start nothing in the background that ends the
  turn.

**The `Next:` line.** Write the `Next:` line only when the dev invoked the skill: `Next: <command>` in a
code span as the last line of the answer, what the dev types next as this skill's own rule picks it, a
command or a word. It is the dev's, never run by this skill. When the rule picks none, write no line.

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

## Read

1. `${CLAUDE_PLUGIN_ROOT}/templates/brief.md`: the form and its rules, the routing of model and effort, the
   Worker's name, where the config comes from, the start line and the new Lead. Follow it.
2. The source `$ARGUMENTS` names, or the conversation's current work when it names none: an issue with
   `gh issue view <n> --comments`, a spec from its file, a follow-up from the Recap above. Read it to judge
   its kind and scope; a Brief points at it and retells none of it.
3. The config, as the template says: `dw-sdlc config`.

When you cannot tell what the work is, ask one question and stop. A model or an effort in the dev's words,
in `$ARGUMENTS` or the conversation, is their word on the routing.

Work that needs a grilling and may land as several pull requests gets no Brief, as the template's section A
grilling says. Say so in one line, recommend what that section has this session do, a grilling and a cut
with `/to-tickets`, and stop.

## The answer

Write it in the conversation's language around the Brief; the Brief itself stays English. A line naming the
Worker, its model and effort with the reason. For a Brief that needs a grilling, a line saying the Worker
grills the dev in its own terminal. Then the three ways out. Recommend the lightest that fits:

- the issue, when the dev said not now;
- the Lead otherwise.

1. **Lead.** A new Lead, named and started as the template's new Lead says, its ticket the source: an issue
   or a spec as it is, and an idea or a follow-up filed first as an issue whose body is the Brief. The
   model and effort of this Brief follow the ticket, so the Worker runs on what the dev saw. Say the Lead's
   name and that it takes the work from here. An issue with open sub-issues runs as its sub-issues, a
   Worker each, routed by the Lead: say so, and pass only a model or an effort in the dev's words, a word for
   one sub-issue as `#<m>:<model>/<effort>`.
2. **Issue.** A new issue whose body is the Brief, startable later with `/implement #N`, the implement line
   the template names. When the source is already an issue, the new one points at it.
3. **Start line.** The block the template describes, at the left margin, since an indent would enter the
   Brief. The Brief is inside it, printed once, so the dev pastes one block and reads the Brief there.

Then one line: which word picks each way, `start`, `issue` or `line`.

Under `footprint` `local` in the config, as the template's section Footprint local says, the issue way is
gone: offer the Lead and the start line, picked by `start` or `line`, and recommend the start line when the
dev said not now. The Lead's ticket for an idea or a follow-up is its Brief file, written on "start" in
the place of the issue.

Then stop. Nothing runs before the dev's word. On "start", file the issue the Lead needs, if any, then
start the Lead and report it by the template's exit codes; its exit 2 turns the answer to the start line. On "issue", under footprint `github`, file it with `gh issue create
--title <title> --body-file <file>`, using the Brief as the template says for an issue's body, then give
the `/implement #N` line and a start line whose first message is that line. On "line", the start line is
theirs to run.

End with the `Next:` line, its word the one that picks the way you recommended. The closed list:

- the way you recommended: its word;
- a question asked because the work is unclear: no line;
- work that needs a grilling and may land as several pull requests: no line.
