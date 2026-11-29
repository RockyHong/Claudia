# Troubleshooting

Pick how you're running Claudia, then follow the steps.

| How you run it | Jump to |
|---|---|
| `npx @rockyhong/claudia` | [npx](#npx) |
| Desktop app (Claudia.exe / Claudia.app) | [Standalone](#standalone) |
| Cloned the repo / developing | [Dev](#dev) |

---

## npx

### Server disconnected

The terminal running `npx @rockyhong/claudia` was closed or crashed. Restart it:

```bash
npx @rockyhong/claudia
```

If it fails to start, check if something else is using the port:

```bash
# macOS / Linux
lsof -i :48901

# Windows
netstat -ano | findstr 48901
```

Kill the conflicting process, then try again.

### Sessions not appearing

Hooks may need reinstalling. The dashboard prompts you automatically, but you can verify manually:

```bash
claude config list hooks
```

Look for entries pointing to `127.0.0.1:48901/hook/`. If missing, stop and restart `npx @rockyhong/claudia` — it re-registers hooks on startup.

After the server crashes or stops answering, hooks stop reporting until the server is back and restores `~/.claudia/running` — within about 10 s of it answering again ([how](../specs/hooks.md#liveness-contract)). With no dashboard open, a permission request shows in the terminal, not on the card.

Sessions dispatched from inside another Claude Code session — headless runs, SDK sessions, subagent work — get no card on purpose ([why](../specs/sessions.md#lifecycle)). Claudia's board is the set of terminals you can jump to, and those sessions have no terminal of their own; their work shows up as the launching session staying busy.

---

## Standalone

### macOS: "Claudia is damaged and can't be opened"

The app is fine. Claudia's releases aren't signed with an Apple Developer certificate, so macOS quarantines the download and shows this misleading message instead of the usual "unidentified developer" prompt.

Drag `Claudia.app` to Applications, then clear the quarantine flag:

```bash
xattr -dr com.apple.quarantine /Applications/Claudia.app
```

Open it normally afterwards. Every new download needs this again — macOS attaches the flag to the downloaded file, not to Claudia, so upgrading to a later version brings it back.

Right-click → Open does **not** work for this message — macOS offers that escape hatch only for the "unidentified developer" prompt, not for a quarantined unsigned bundle.

### Server disconnected

Close the app completely and reopen it. If the window is stuck:

```bash
# Windows
taskkill /f /im Claudia.exe

# macOS
pkill -f Claudia
```

Then relaunch normally.

### Port conflict

Same check as npx — something else may be on port 48901:

```bash
# macOS / Linux
lsof -i :48901

# Windows
netstat -ano | findstr 48901
```

### Sessions not appearing

Same as npx — verify hooks are installed:

```bash
claude config list hooks
```

Look for entries pointing to `127.0.0.1:48901/hook/`.

---

## Dev

### Server disconnected

If you're running from the repo, restart the dev server:

```bash
npm run dev
```

### Build errors

**Bundle fails with import errors**
Run `npm install` first — esbuild needs to be installed.

**SEA build fails with "postject" errors**
Requires Node 22+. On Windows, run from an elevated terminal if signature removal fails.

**Tauri build fails**
- Install Rust: `curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh`
- Windows: install [Visual Studio Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) with "Desktop development with C++".

### Port conflict / sessions not appearing

Same as the sections above — check port 48901 and verify hooks with `claude config list hooks`.

---

## Still stuck?

**Firewall or antivirus** — Some security software blocks localhost connections on non-standard ports. Whitelist port 48901.

**Server log** — The server on port 48901 records slow hook answers and event-loop stalls (metadata only, no prompt text) in `~/.claudia/server.log`. Attach its last lines when you report a hang.

**File an issue** — [github.com/RockyHong/Claudia/issues](https://github.com/RockyHong/Claudia/issues)
