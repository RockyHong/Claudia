# Claudia

Workflow doctrine — pipeline, dispatch, doc sync, git — loads from [`.claude/rules/harness.md`](.claude/rules/harness.md). This file holds the project's own sections.

## Rules (auto-load on file match)

`.claude/rules/*.md` files attach to file reads via `paths:` frontmatter — full-body rule fires at the decision moment, zero ambient cost when irrelevant.

- **`rules/svelte.md`** — fires on `packages/web/src/**/*.svelte`
  • Svelte 5 runes only; props down, events up; one component, one concern
  • Hand-written scoped CSS per `design-system.html`; `<Tooltip>` not `title`
- **`rules/config-overlay.md`** — fires on `.claude/settings.json`, `.claude/settings.local.json`, `.claude/hooks/**`, `.mcp.json`
  • Trust upstream canonical wiring; prove it fails before adding an overlay
  • Place ambient config at the layer every target runtime loads
- **`rules/ssot-doc-link.md`** — fires on `docs/**/*.md`, `/README.md`, `plugins/*/README.md`
  • Link each concept to its SSOT home on the asserting line, as you write — not back-filled
  • One link per concept per doc; a home that contradicts the line is linked as a declared supersession
- **`rules/dimension-discipline.md`** — fires on `docs/**/*.md`, `/README.md`, `plugins/*/README.md`
  • Classify the doc's dimension — state (true now) vs history (dated chronicle) — before editing, and author to it
  • History declares `dimension: history` in frontmatter; a doc already mixing dimensions is a stop-and-surface tripwire

If rule body needs more context than its summary provides during planning, read the rule file directly before designing — `Read .claude/rules/<name>.md`.

## Tech Stack

Node 20.19+/22.12+ (ESM) + Express 5 + SSE + Svelte 5/Vite, npm workspaces; Tauri shell + Node SEA for desktop and standalone binary.

→ Full stack table, dependency philosophy, architecture rules, observed coding patterns in [`docs/techstack.md`](docs/techstack.md).

## Monorepo — Cross-Package Build Pre-flight

Workspace repo (npm workspaces; packages in [`docs/techstack.md`](docs/techstack.md#packages)). Before committing a change under `packages/` (`server`, `web`), build/typecheck its dependents — a package green on its own can still break its consumers.

npm workspaces has no affected-graph filter, so the pre-flight is the full pair: run `npm test && npm run build`, commit only on green. Package boundaries live in `.claude/rules/` path globs (`packages/web/src/**/*.svelte`), not nested CLAUDE.md.

## Commands

```bash
npm run dev          # Start server in watch mode
npm run build        # Build web UI for production
npm test             # Run all tests
npm run lint         # Check with Biome
npm run lint:fix     # Auto-fix lint issues
npm run format       # Auto-format with Biome
```

## Shell Notes

- **Never use `cd`** — `git -C <path>` for git; absolute paths everywhere else.
- **Always use dedicated tools** — `Glob` / `Grep` / `Read`, never `find` / `ls` / `grep` / `cat` / `head` / `tail` via Bash.

## Planning

- [`docs/overview.md`](docs/overview.md) — product context, data flow, module index.
- [`docs/techstack.md`](docs/techstack.md) — stack, architecture rules, observed coding patterns.
- [`docs/specs/`](docs/specs/index.md) — feature specs, one `.md` per feature; `index.md` holds the catalog table.
- [`docs/work/`](docs/work/README.md) — open cards (`BUG-###` / `DEBT-###` / `GAP-###` append-only threads), captured via `/super-bootstrap:log`, deleted on resolve; `README.md` holds the thread contract + ID shape.
- [`docs/decisions.md`](docs/decisions.md) — closed forks / rejected directions, all domains (history dimension). See its scope header for admission criteria; checked at triage.
- [`docs/building.md`](docs/building.md) — build instructions (npx, Tauri).
- [`docs/help/`](docs/help/troubleshooting.md) — user-facing help (troubleshooting, privacy).
- [`docs/terminology.md`](docs/terminology.md) — the project term home: one canonical word per concept.
- `.claude/rules/` — path-scoped rules, full-body fires on file match (see Rules section above)

> `docs/specs/` = permanent source of truth; working design and plan live as blocks on the owning card's thread.
