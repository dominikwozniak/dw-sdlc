---
name: sdlc-session
description: Name this herdr session as a Lead or a Worker, or list the live sessions. Invoke it when the dev types /sdlc-session, or asks in their own words to name or rename this session or to give it a role, such as "rename this session to lead-x", "this session is the lead", "this is the orchestrator" or "name me as a worker". Not for starting Workers, which is /sdlc-delegate.
argument-hint: "[lead [topic] | worker [name] | ls]"
model: haiku
effort: low
---

# sdlc-session

A helper, never a required step: it names this session in herdr, the terminal manager, or lists the live
sessions.

Every subcommand acts on this session alone, the terminal `$HC_TERMINAL_ID`.

## Every run

<!-- skill-frame:start exit-2,words -->

**Exit 2.** A `dw-sdlc` command that exits 2 could not run. Under `--json` it prints
`{ error, remedy, performed }`, where `performed` lists what it ran before it stopped, empty when it ran
nothing; without `--json` it prints one line, the problem and its remedy. Show the error and the remedy,
and what `performed` lists, then stop, unless this skill gives that command's exit 2 a rule of its own.

**Words.** What this skill means by these, for a repository whose glossary does not say:

- **Brief**: the fixed-shape first message a Worker starts from: its goal, a pointer to its source, what it may write and must not do, its proof, and where it reports.
- **Lead**: the session that cuts the dev's work into Briefs, hands each to a Worker and answers the dev for all of them; it writes no code until the dev says otherwise.
- **Worker**: a session that carries one Brief to its end itself, reporting to its Lead when it has one; it starts no other session.
- **Recap**: the fixed-shape session report of `/sdlc-recap`: where the work stands, what happened, whether the session can close, and what comes next. A Worker reports to its Lead with one.
- **Primitive**: the smallest unit of meaning a repository exposes to an agent, such as a module, a hook, a script, a config key or a skill, each listed in its catalogue.
- **Sweep**: the removal, by `/sdlc-sweep`, of what finished work leaves behind and holds nothing to lose: a landed branch, a clean worktree whose work has landed, and the terminal of a Worker the sweeping session started. What could still hold work stays, for the dev to decide.

<!-- skill-frame:end -->

## No arguments

`/sdlc-session` alone prints this table and nothing else:

| subcommand      | what it does                                     | when to use it                                |
| --------------- | ------------------------------------------------ | --------------------------------------------- |
| `lead [topic]`  | names this session a Lead                        | this session will hand work to Workers        |
| `worker [name]` | names this session a Worker                      | you started this session by hand for a ticket |
| `ls`            | lists every live session, its role, name, status | you lost track of which terminal is which     |

Examples: `/sdlc-session lead release-notes`, `/sdlc-session worker 12-fix-links`, `/sdlc-session ls`.

## The topic

With a topic from the dev, use it as given. Without one, take it from the current work, in this order: the
issue number and a short slug (`489-session-helper`), else the branch name, else the topic of this
conversation. The command builds the name from it.

For a Delegation of several tickets, take what the tickets share: the slug of their spec or parent issue
(`session-helper`), else the lowest and highest issue number with the theme (`611-613-worker-plan`). The
first ticket alone names one piece of it.

## `lead [topic]`

1. Find the topic.
2. Run:

   ```bash
   dw-sdlc session name <topic> --role lead --json
   ```

3. Take each `by: "agent"` step of `next` in order. Answer in one line with `details.name` and where the
   topic came from, such as `named lead-489-session-helper, from issue #489`, so the dev can correct it;
   when `details.renamed` is false, say this session already had that name.

Then this session is a Lead for the rest of the conversation, with these habits. A session that
`/sdlc-delegate` already made a Lead has them in force: the run only puts the name on its terminal.

- It writes no code and commits nothing. It turns work into tickets or Briefs, and keeps one thing at a
  time with the dev.
- Once tickets exist it offers `/sdlc-delegate` in one line and waits for the dev's go.
- The dev lifts it in their own words, such as "do it here". Then this session codes,
  and the name stays.

This is a habit, not a rule: no guard enforces it. A label alone makes no Workers this Lead's children.
When the dev asks it to take over Workers another session started, say it cannot, since herdr gives a
terminal its parent when it starts and `hc` cannot change it, and offer `/sdlc-delegate` for new work.

## `worker [name]`

For a session the dev started by hand for one ticket. The name given is the topic; without one, find it as
above. Run:

```bash
dw-sdlc session name <topic> --role worker --json
```

Answer as the Lead form does. This session keeps coding; no Lead lists it in `worker ls`, since it has no
parent.

## `ls`

```bash
dw-sdlc session ls
```

Show the table as it is printed: role, name, address, status and folder of every live session, not only the
Workers of one Lead as `worker ls` does.

## Words

The dev may say "orchestrator" for a Lead: understand it, and answer with Lead.
