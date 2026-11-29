# Hooks

The integration contract between Claude Code and Claudia.

## Protocol

Claude Code's hook system runs shell commands at lifecycle points. Claudia installs shell commands that test a liveness marker, then `curl`-POST stdin JSON to the server:

```
Claude Code → stdin JSON → curl POST /hook/:type → hook-transform.js → session-tracker
```

**Critical detail**: data comes via **stdin JSON** and reaches the POST body through stdin, never through argv. Foreground hooks use `-d @-`; the background hooks (`Stop`, `SessionEnd`) read stdin first, then pipe it to a backgrounded `curl --data-binary @-`. An argv body breaks on Windows: Git Bash re-encodes argv to the ANSI codepage (e.g. cp950), so non-ASCII text arrives as invalid JSON and the event is dropped.

`SessionStart` and `UserPromptSubmit` carry one extra header, `X-Hook-Pid` — the hook shell's own Windows pid, read from `/proc/$$/winpid`. The hook computes nothing else: the server walks that pid to find the session's terminal window and its nesting depth ([Sessions § Window linking](sessions.md#window-linking)), which keeps the resolution logic out of the user's `settings.json` — a file that only changes when hooks are reinstalled (see Installation Flow below).

## Liveness contract

A hook never fails Claude Code and never makes it wait on a Claudia that is not there.

- **Marker** — the server writes `~/.claudia/running` once it listens, re-writes it on a ~10 s heartbeat when it is missing, and deletes it on graceful shutdown. Every hook command tests `$HOME/.claudia/running` first and exits 0 without curl when it is absent, so a Claudia that is not running costs a shell test. Only a server on port 48901 owns the marker.
- **Crash** — every `curl` carries `--connect-timeout 0.2`. When curl gets no HTTP response (refused or timed-out connect, `--max-time`, empty reply), the hook deletes the marker and later hooks skip at once. A live server restores a wrongly removed marker on its next heartbeat; a wedged event loop does not, so hooks keep skipping while it is wedged.
- **Wedged server** — `PreToolUse`, `PostToolUse`, `SubagentStop` and `PreCompact` carry `--max-time 2`. `SessionStart` and `UserPromptSubmit` carry `--max-time 8`: they stay foreground so the server can walk the hook shell's pid, and the bound sits above that walk's own 5 s cap. `Stop` and `SessionEnd` run backgrounded with `--max-time 5`, so a wedged server leaves no orphaned `curl` behind.
- **`PermissionRequest`** — the server holds it only while at least one dashboard SSE client is connected. With none, it answers at once with no decision, and Claude Code shows its own terminal prompt. When the last SSE client disconnects, every held request is released the same way. The hook carries no `--max-time`; its settings entry has `"timeout": 300` as the last defence against a wedged server with a dashboard open.

## Hook Types

| Hook | State | Purpose |
|---|---|---|
| `SessionStart` | idle | New session |
| `UserPromptSubmit` | busy | User sent a prompt |
| `PreToolUse` | busy | Tool about to run |
| `PostToolUse` | busy | Tool finished |
| `PermissionRequest` | pending | Needs approval |
| `Stop` | idle | Turn complete |
| `SessionEnd` | stopped | Session closed |
| `SubagentStop` | busy | Subagent finished |
| `PreCompact` | busy | Context compaction |

## Installation Flow

1. **First run** — HookGate overlay blocks the dashboard until hooks are installed. One button, one action.
2. **Merge strategy** — `mergeHooks()` adds Claudia's hooks to `~/.claude/settings.json`, preserving other tools' hooks. Each hook type gets its own array entry.
3. **Staying current** — the installed command text can fall behind a newer Claudia. The dashboard compares what the file holds against `CLAUDIA_HOOKS` (content, not a version stamp — Claudia adds no key of its own to a file it does not own) and reports `stale` alongside `installed` on `/api/hooks/status`. A stale install gets a dismissible prompt, never an automatic rewrite: **Claudia writes `~/.claude/settings.json` only when the user confirms**. The board stays usable meanwhile, because the server still accepts the previous generation of hook headers.
4. **Re-sync composition** — installing is `removeHooks()` → `mergeHooks()`, never `mergeHooks()` alone. `mergeHooks` walks only the events Claudia currently ships, so an entry from a hook type Claudia has since retired would otherwise outlive even a manual reinstall.
5. **Removal** — `removeHooks()` strips only Claudia entries. `npx @rockyhong/claudia uninstall` does full cleanup.
6. **Silent failure** — a hook exits 0 whatever the server does: a missing marker, a refused connection, a timeout and an HTTP error all end the same way, so Claude Code keeps working (see the liveness contract above).

## Design Decisions

- **Hardcoded port 48901** — no discovery needed, hooks are static strings; their shell work is reading their own pid and testing the liveness marker ([§ Liveness contract](#liveness-contract))
- **Unidirectional by design** — hooks push to server, server pushes to browser via SSE. Two one-way pipes.
- **Legacy `/event` endpoint** — accepts pre-formatted events for backwards compatibility; all hooks use `/hook/:type`
