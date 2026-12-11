# Handoff briefs

How work is coordinated between Claude chat (planning, research, review) and Claude Code
sessions (building, running, committing). The owner relays one-line prompts between them.

## The loop

1. **Chat writes a brief** here: `NNN-short-title.md`, status `ready`.
2. **Owner starts a Claude Code session** in this repo with:
   `Do docs/handoff/NNN-short-title.md`
3. **Claude Code** reads AGENTS.md, docs/decisions.md and the brief; does the work; fills in the
   brief's **Report** section; appends to docs/decisions.md; sets status to `done` (or `blocked`);
   commits.
4. **Owner tells chat** `NNN done`.
5. **Chat reviews** (git log and diff, output files, acceptance checks), writes findings into the
   brief's **Review** section, and writes the next brief.

## Rules

- Claude Code edits only the **Status** line and the **Report** section of a brief.
- Chat edits only the **Review** section of a brief once it is in progress or done.
- Decisions that belong to the owner are listed under "Owner decisions" in the Report, never made
  silently.
- One brief per session. If a brief turns out too big, report what was done and propose a split.

## Brief template

```
# NNN — Title
Status: ready | in progress | done | blocked
Phase:
Written by: Claude chat, YYYY-MM-DD

## Goal
## Context (read first)
## Scope (in / out)
## Requirements
## Acceptance checks
## Owner decisions to surface
## Report (Claude Code fills in)
## Review (Claude chat fills in)
```
