# BUG-2yxx — Claudia server stopped answering `/hook/SessionStart` for ~67 s

**Logged:** 2026-11-29 · **Source:** split from BUG-7tky part (b), per its Verdict Q2 (gateway pick A)
**Problem:** On 2026-11-29 a `/clear` in a Claude Code session waited ~67 s (12:59:27 → 13:00:35 local) on Claudia's SessionStart hook; a new `node bin\cli.js` listener on `:48901` started at 13:00:39. Claude Code's command-hook default timeout is 600 s, so the curl ended on its own — the server answered late or its connection dropped. Why the server stopped answering is unknown: no server log exists for that window, and a static read of the route found no blocking path that reaches 67 s (see BUG-7tky Verdict, "root cause (b)").
**Area:** `packages/server/src/index.js` (`/hook/:type` route, `completeHookEvent`), `bin/cli.js` (`runStart` replace path, `/api/shutdown` fetch with no timeout)
**Prior:** Capture plan for the next stall — a request-timing log line in `/hook/:type` (receive / answer timestamps per event) and a `claude --debug` run, so the hung hook and the server state are both on record.

## Progress — 2026-11-29

Capture plan's server half landed: `~/.claudia/server.log` (`packages/server/src/server-log.js`) records `start` / `shutdown` (pid, reason), `slow-hook` (a `/hook/:type` answer over 1 s; a PermissionRequest held for a dashboard decision is excluded) and `loop-stall` (event loop late by over 2 s). Next step: on the next stall, read the log lines around it — `loop-stall` points at a blocked event loop, `slow-hook` with no `loop-stall` at a slow async path, a `start` with no prior `shutdown` at a crashed or killed process — and run `claude --debug` if it reproduces. Hooks no longer wait on a wedged server (bounded curl, liveness marker), so a stall now shows as missed dashboard events, not a stalled session.
