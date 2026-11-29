import { describe, expect, it } from "vitest";
import {
	CLAUDIA_MARKER,
	claudiaHooksAreStale,
	hasClaudiaHooks,
	mergeHooks,
	removeHooks,
	resyncHooks,
} from "./hooks.js";

// A hook entry belonging to another tool — must stay invisible to the
// staleness predicate and untouched by a re-sync.
function foreignEntry(command = "echo other-tool") {
	return { matcher: "", hooks: [{ type: "command", command }] };
}

function claudiaEntry(command) {
	return { matcher: ".*", hooks: [{ type: "command", command }] };
}

describe("hasClaudiaHooks", () => {
	it("returns false for empty settings", () => {
		expect(hasClaudiaHooks({})).toBe(false);
	});

	it("returns false when no Claudia hooks present", () => {
		const settings = {
			hooks: {
				PreToolUse: [
					{ matcher: "", hooks: [{ type: "command", command: "echo hello" }] },
				],
			},
		};
		expect(hasClaudiaHooks(settings)).toBe(false);
	});

	it("returns true when Claudia hooks are present (nested format)", () => {
		const settings = {
			hooks: {
				PreToolUse: [
					{
						matcher: "",
						hooks: [
							{
								type: "command",
								command: `node -e "http://${CLAUDIA_MARKER}"`,
							},
						],
					},
				],
			},
		};
		expect(hasClaudiaHooks(settings)).toBe(true);
	});

	it("returns true when old bare-format Claudia hooks are present", () => {
		const settings = {
			hooks: {
				PreToolUse: [{ command: `curl -s http://${CLAUDIA_MARKER}` }],
			},
		};
		expect(hasClaudiaHooks(settings)).toBe(true);
	});
});

const MARKER_GUARD = '[ -f "$HOME/.claudia/running" ] || exit 0;';
const MARKER_CLEAR = 'rm -f "$HOME/.claudia/running"';

describe("mergeHooks", () => {
	it("adds hooks to empty settings", () => {
		const result = mergeHooks({});
		expect(result.hooks.PreToolUse).toHaveLength(1);
		expect(result.hooks.PostToolUse).toHaveLength(1);
		expect(result.hooks.Stop).toHaveLength(1);
		expect(result.hooks.SubagentStop).toHaveLength(1);
		expect(result.hooks.PreCompact).toHaveLength(1);
		const hook = result.hooks.PreToolUse[0];
		expect(hook.matcher).toBe(".*");
		expect(hook.hooks).toHaveLength(1);
		expect(hook.hooks[0].type).toBe("command");
		expect(hook.hooks[0].command).toContain(CLAUDIA_MARKER);
	});

	it("includes SubagentStop and PreCompact hooks", () => {
		const result = mergeHooks({});
		const subagentHook = result.hooks.SubagentStop[0];
		expect(subagentHook.matcher).toBe(".*");
		expect(subagentHook.hooks[0].command).toContain("/hook/SubagentStop");
		const precompactHook = result.hooks.PreCompact[0];
		expect(precompactHook.matcher).toBe(".*");
		expect(precompactHook.hooks[0].command).toContain("/hook/PreCompact");
	});

	it("generates curl-based hook commands", () => {
		const result = mergeHooks({});
		const cmd = result.hooks.PreToolUse[0].hooks[0].command;
		expect(cmd).toContain("curl");
		expect(cmd).toContain("/hook/PreToolUse");
		expect(cmd).toContain("-d @-");
	});

	// The payload must never ride argv: on Windows, Git Bash hands argv to
	// curl.exe re-encoded to the ANSI codepage (e.g. cp950), so UTF-8 CJK text
	// arrives as Big5 bytes — some with a 0x5C trail byte that JSON reads as an
	// escape — and the server's body-parser rejects the event.
	it.each([
		"Stop",
		"SessionEnd",
	])("feeds the %s background hook body via stdin, not argv", (event) => {
		const cmd = mergeHooks({}).hooks[event][0].hooks[0].command;
		expect(cmd).toContain(`/hook/${event}`);
		expect(cmd).not.toContain('-d "$input"');
		expect(cmd).toContain("printf '%s' \"$input\" | curl");
		expect(cmd).toContain("--data-binary @-");
		// Still non-blocking: marker test first, then stdin read eagerly, curl
		// backgrounded, exit 0.
		expect(cmd.startsWith(MARKER_GUARD)).toBe(true);
		expect(cmd).toContain("input=$(cat);");
		expect(cmd).toMatch(/& exit 0$/);
	});

	it.each([
		"Stop",
		"SessionEnd",
	])("%s background hook carries the marker check, connect-timeout and max-time 5", (event) => {
		const cmd = mergeHooks({}).hooks[event][0].hooks[0].command;
		expect(cmd).toContain("--connect-timeout 0.2");
		// Bounds an orphaned background curl when the server wedges.
		expect(cmd).toContain("--max-time 5 ");
		expect(cmd).toContain(MARKER_CLEAR);
	});

	it("preserves existing user hooks", () => {
		const settings = {
			hooks: {
				PreToolUse: [
					{
						matcher: "",
						hooks: [{ type: "command", command: "echo user-hook" }],
					},
				],
			},
		};
		const result = mergeHooks(settings);
		expect(result.hooks.PreToolUse).toHaveLength(2);
		expect(result.hooks.PreToolUse[0].hooks[0].command).toBe("echo user-hook");
		expect(result.hooks.PreToolUse[1].hooks[0].command).toContain(
			CLAUDIA_MARKER,
		);
	});

	it("replaces existing Claudia hooks (idempotent)", () => {
		const settings = {
			hooks: {
				PreToolUse: [
					{
						matcher: "",
						hooks: [{ type: "command", command: "echo user-hook" }],
					},
					{
						matcher: "",
						hooks: [
							{
								type: "command",
								command: `node -e "http://${CLAUDIA_MARKER} old"`,
							},
						],
					},
				],
			},
		};
		const result = mergeHooks(settings);
		expect(result.hooks.PreToolUse).toHaveLength(2);
		expect(result.hooks.PreToolUse[0].hooks[0].command).toBe("echo user-hook");
		expect(result.hooks.PreToolUse[1].hooks[0].command).toContain(
			CLAUDIA_MARKER,
		);
	});

	it("replaces old bare-format Claudia hooks", () => {
		const settings = {
			hooks: {
				PreToolUse: [{ command: `curl -s http://${CLAUDIA_MARKER} -d old` }],
			},
		};
		const result = mergeHooks(settings);
		expect(result.hooks.PreToolUse).toHaveLength(1);
		expect(result.hooks.PreToolUse[0].matcher).toBe(".*");
		expect(result.hooks.PreToolUse[0].hooks[0].command).toContain(
			CLAUDIA_MARKER,
		);
	});

	it("does not mutate the original settings", () => {
		const settings = {
			hooks: {
				PreToolUse: [
					{ matcher: "", hooks: [{ type: "command", command: "echo hi" }] },
				],
			},
		};
		const original = JSON.parse(JSON.stringify(settings));
		mergeHooks(settings);
		expect(settings).toEqual(original);
	});

	it("preserves non-hook settings", () => {
		const settings = { theme: "dark", permissions: { allow: ["Read"] } };
		const result = mergeHooks(settings);
		expect(result.theme).toBe("dark");
		expect(result.permissions).toEqual({ allow: ["Read"] });
	});

	it("SessionStart and UserPromptSubmit send the shell's own Windows pid, resolving nothing themselves", () => {
		const result = mergeHooks({});
		for (const hookType of ["SessionStart", "UserPromptSubmit"]) {
			const cmd = result.hooks[hookType][0].hooks[0].command;
			// `$$` is load-bearing — /proc/self/winpid names the forked `cat`,
			// which is already dead by the time the server reads the pid.
			expect(cmd).toContain(
				'-H "X-Hook-Pid: $(cat /proc/$$/winpid 2>/dev/null)"',
			);
			// Resolution moved into the server — no child process per hook.
			expect(cmd).not.toContain("powershell");
			expect(cmd).not.toContain("MainWindowHandle");
			expect(cmd).not.toContain("X-Hook-Window");
			expect(cmd).not.toContain("X-Hook-Nested");
			// The install-detection marker is untouched by the thinning.
			expect(cmd).toContain(CLAUDIA_MARKER);
		}

		// Other hooks carry no pid header
		const preToolCmd = result.hooks.PreToolUse[0].hooks[0].command;
		expect(preToolCmd).not.toContain("X-Hook-Pid");
	});

	it("the pid substitution survives the JSON round-trip into settings.json verbatim", () => {
		const result = mergeHooks({});
		const roundTripped = JSON.parse(JSON.stringify(result));
		for (const hookType of ["SessionStart", "UserPromptSubmit"]) {
			const cmd = roundTripped.hooks[hookType][0].hooks[0].command;
			expect(cmd).toBe(result.hooks[hookType][0].hooks[0].command);
			expect(cmd).toContain("$(cat /proc/$$/winpid 2>/dev/null)");
		}
	});
});

describe("liveness contract in hook commands", () => {
	const MAX_TIME = {
		PreToolUse: "2",
		PostToolUse: "2",
		SubagentStop: "2",
		PreCompact: "2",
		SessionStart: "8",
		UserPromptSubmit: "8",
	};

	it.each(
		Object.entries(MAX_TIME),
	)("%s foreground hook: marker check first, connect-timeout 0.2, max-time %s", (event, maxTime) => {
		const entry = mergeHooks({}).hooks[event][0].hooks[0];
		const cmd = entry.command;
		expect(cmd.startsWith(MARKER_GUARD)).toBe(true);
		expect(cmd).toContain("--connect-timeout 0.2");
		expect(cmd).toContain(`--max-time ${maxTime} `);
		expect(cmd).toContain("-d @-");
		expect(cmd).toContain(MARKER_CLEAR);
		// A hook never fails Claude Code.
		expect(cmd).toMatch(/exit 0$/);
		expect(entry.timeout).toBeUndefined();
	});

	it("PermissionRequest: connect-timeout, no max-time, 300 s entry timeout", () => {
		const entry = mergeHooks({}).hooks.PermissionRequest[0].hooks[0];
		expect(entry.command.startsWith(MARKER_GUARD)).toBe(true);
		expect(entry.command).toContain("--connect-timeout 0.2");
		expect(entry.command).not.toContain("--max-time");
		expect(entry.timeout).toBe(300);
	});

	it("only PermissionRequest carries an entry timeout", () => {
		const hooks = mergeHooks({}).hooks;
		for (const [event, list] of Object.entries(hooks)) {
			const has = "timeout" in list[0].hooks[0];
			expect(has).toBe(event === "PermissionRequest");
		}
	});

	it("keeps the X-Hook-Pid header on SessionStart and UserPromptSubmit", () => {
		for (const event of ["SessionStart", "UserPromptSubmit"]) {
			const cmd = mergeHooks({}).hooks[event][0].hooks[0].command;
			expect(cmd).toContain("X-Hook-Pid");
		}
	});

	it("never passes the body through argv", () => {
		for (const list of Object.values(mergeHooks({}).hooks)) {
			const cmd = list[0].hooks[0].command;
			expect(cmd).not.toContain('-d "$input"');
			expect(cmd).toMatch(/(-d|--data-binary) @-/);
		}
	});

	it("detects the previous hook text as stale and removes it", () => {
		const oldCmd = (event) =>
			`curl -sfS -X POST -H "Content-Type: application/json" -d @- http://127.0.0.1:48901/hook/${event} 2>/dev/null || true`;
		const settings = mergeHooks({});
		settings.hooks.PreToolUse = [claudiaEntry(oldCmd("PreToolUse"))];
		settings.hooks.PermissionRequest = [
			claudiaEntry(oldCmd("PermissionRequest")),
		];
		expect(claudiaHooksAreStale(settings)).toBe(true);
		const removed = removeHooks(settings);
		expect(removed.hooks).toBeUndefined();
		expect(claudiaHooksAreStale(resyncHooks(settings))).toBe(false);
	});

	it("removes new-format entries including the timeout key", () => {
		const removed = removeHooks(mergeHooks({}));
		expect(removed.hooks).toBeUndefined();
	});

	it("a PermissionRequest entry missing its timeout reads as stale", () => {
		const settings = JSON.parse(JSON.stringify(mergeHooks({})));
		delete settings.hooks.PermissionRequest[0].hooks[0].timeout;
		expect(claudiaHooksAreStale(settings)).toBe(true);
	});
});

describe("removeHooks", () => {
	it("removes only Claudia hooks (nested format)", () => {
		const settings = {
			hooks: {
				PreToolUse: [
					{
						matcher: "",
						hooks: [{ type: "command", command: "echo user-hook" }],
					},
					{
						matcher: "",
						hooks: [
							{
								type: "command",
								command: `node -e "http://${CLAUDIA_MARKER}"`,
							},
						],
					},
				],
			},
		};
		const result = removeHooks(settings);
		expect(result.hooks.PreToolUse).toHaveLength(1);
		expect(result.hooks.PreToolUse[0].hooks[0].command).toBe("echo user-hook");
	});

	it("removes old bare-format Claudia hooks", () => {
		const settings = {
			hooks: {
				PreToolUse: [
					{ command: "echo user-hook" },
					{ command: `curl -s http://${CLAUDIA_MARKER}` },
				],
			},
		};
		const result = removeHooks(settings);
		expect(result.hooks.PreToolUse).toHaveLength(1);
		expect(result.hooks.PreToolUse[0].command).toBe("echo user-hook");
	});

	it("removes empty hook arrays and hooks object", () => {
		const settings = {
			hooks: {
				PreToolUse: [
					{
						matcher: "",
						hooks: [
							{
								type: "command",
								command: `node -e "http://${CLAUDIA_MARKER}"`,
							},
						],
					},
				],
			},
		};
		const result = removeHooks(settings);
		expect(result.hooks).toBeUndefined();
	});

	it("is a no-op when no Claudia hooks exist", () => {
		const settings = {
			hooks: {
				PreToolUse: [
					{
						matcher: "",
						hooks: [{ type: "command", command: "echo user-hook" }],
					},
				],
			},
		};
		const result = removeHooks(settings);
		expect(result.hooks.PreToolUse).toHaveLength(1);
	});

	it("does not mutate the original settings", () => {
		const settings = {
			hooks: {
				PreToolUse: [
					{
						matcher: "",
						hooks: [
							{
								type: "command",
								command: `node -e "http://${CLAUDIA_MARKER}"`,
							},
						],
					},
				],
			},
		};
		const original = JSON.parse(JSON.stringify(settings));
		removeHooks(settings);
		expect(settings).toEqual(original);
	});

	it("preserves non-hook settings", () => {
		const settings = {
			theme: "dark",
			hooks: {
				PreToolUse: [
					{
						matcher: "",
						hooks: [
							{
								type: "command",
								command: `node -e "http://${CLAUDIA_MARKER}"`,
							},
						],
					},
				],
			},
		};
		const result = removeHooks(settings);
		expect(result.theme).toBe("dark");
	});
});

describe("claudiaHooksAreStale", () => {
	it("is false for a file holding the current hook text", () => {
		expect(claudiaHooksAreStale(mergeHooks({}))).toBe(false);
	});

	it("is true when the file holds older Claudia hook text", () => {
		const settings = mergeHooks({});
		settings.hooks.PreToolUse = [
			claudiaEntry(`curl -s http://${CLAUDIA_MARKER}/PreToolUse`),
		];
		expect(claudiaHooksAreStale(settings)).toBe(true);
	});

	it("is true when the file holds the argv-body background hook text", () => {
		// The exact Stop / SessionEnd text shipped before the body moved to stdin.
		const argvBody = (event) =>
			`input=$(cat); (curl -sfS -X POST -H "Content-Type: application/json" -d "$input" http://127.0.0.1:48901/hook/${event} 2>/dev/null &) ; true`;
		const settings = mergeHooks({});
		settings.hooks.Stop = [claudiaEntry(argvBody("Stop"))];
		settings.hooks.SessionEnd = [claudiaEntry(argvBody("SessionEnd"))];
		expect(claudiaHooksAreStale(settings)).toBe(true);
		const refreshed = resyncHooks(settings);
		expect(claudiaHooksAreStale(refreshed)).toBe(false);
		expect(refreshed.hooks.Stop[0].hooks[0].command).toContain(
			"--data-binary @-",
		);
	});

	it("is true when a Claudia entry survives for a retired hook type", () => {
		const settings = mergeHooks({});
		settings.hooks.Notification = [
			claudiaEntry(`curl -s http://${CLAUDIA_MARKER}/Notification`),
		];
		expect(claudiaHooksAreStale(settings)).toBe(true);
	});

	it("ignores another tool's hooks", () => {
		const settings = mergeHooks({});
		settings.hooks.PreToolUse.push(foreignEntry());
		settings.hooks.Notification = [foreignEntry("echo notify")];
		expect(claudiaHooksAreStale(settings)).toBe(false);
	});

	it("is order-insensitive on Claudia's own entries", () => {
		const settings = mergeHooks({});
		// Claudia's entry sits *before* the other tool's — a pure reordering
		// relative to what mergeHooks re-appends, not a content change.
		settings.hooks.PreToolUse = [settings.hooks.PreToolUse[0], foreignEntry()];
		expect(claudiaHooksAreStale(settings)).toBe(false);
	});

	it("compares by content, not by key order inside an entry", () => {
		const settings = mergeHooks({});
		const entry = settings.hooks.PreToolUse[0];
		settings.hooks.PreToolUse = [
			{
				hooks: [{ command: entry.hooks[0].command, type: "command" }],
				matcher: entry.matcher,
			},
		];
		expect(claudiaHooksAreStale(settings)).toBe(false);
	});

	it("does not throw on absent, empty or malformed settings", () => {
		expect(() => claudiaHooksAreStale({})).not.toThrow();
		expect(() => claudiaHooksAreStale(undefined)).not.toThrow();
		expect(() => claudiaHooksAreStale(null)).not.toThrow();
		expect(() => claudiaHooksAreStale("nonsense")).not.toThrow();
		expect(() => claudiaHooksAreStale({ hooks: "nonsense" })).not.toThrow();
		expect(() =>
			claudiaHooksAreStale({ hooks: { PreToolUse: 42 } }),
		).not.toThrow();
		expect(typeof claudiaHooksAreStale({})).toBe("boolean");
	});
});

describe("resyncHooks", () => {
	it("installs the current hook text into empty settings", () => {
		const result = resyncHooks({});
		expect(result).toEqual(mergeHooks({}));
		expect(claudiaHooksAreStale(result)).toBe(false);
	});

	it("garbage-collects a Claudia entry for a retired hook type", () => {
		const settings = mergeHooks({});
		settings.hooks.Notification = [
			claudiaEntry(`curl -s http://${CLAUDIA_MARKER}/Notification`),
		];
		const result = resyncHooks(settings);
		expect(result.hooks.Notification).toBeUndefined();
		expect(claudiaHooksAreStale(result)).toBe(false);
	});

	it("refreshes stale Claudia hook text", () => {
		const settings = mergeHooks({});
		settings.hooks.PreToolUse = [
			claudiaEntry(`curl -s http://${CLAUDIA_MARKER}/PreToolUse`),
		];
		const result = resyncHooks(settings);
		expect(result.hooks.PreToolUse).toHaveLength(1);
		expect(result.hooks.PreToolUse[0]).toEqual(
			mergeHooks({}).hooks.PreToolUse[0],
		);
	});

	it("leaves another tool's hooks untouched", () => {
		const settings = mergeHooks({});
		settings.hooks.PreToolUse.unshift(foreignEntry());
		settings.hooks.Notification = [foreignEntry("echo notify")];
		const result = resyncHooks(settings);
		expect(result.hooks.PreToolUse[0]).toEqual(foreignEntry());
		expect(result.hooks.Notification).toEqual([foreignEntry("echo notify")]);
	});

	it("preserves non-hook settings and does not mutate the original", () => {
		const settings = { theme: "dark", hooks: { PreToolUse: [foreignEntry()] } };
		const original = JSON.parse(JSON.stringify(settings));
		const result = resyncHooks(settings);
		expect(result.theme).toBe("dark");
		expect(settings).toEqual(original);
	});

	it("is idempotent", () => {
		const once = resyncHooks({ hooks: { PreToolUse: [foreignEntry()] } });
		expect(resyncHooks(once)).toEqual(once);
	});
});
