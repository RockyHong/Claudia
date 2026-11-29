import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createServerLog, startLoopStallMonitor } from "./server-log.js";

let dir;
const logPath = () => path.join(dir, "server.log");
const lines = () => fs.readFileSync(logPath(), "utf8").trim().split("\n");

beforeEach(() => {
	dir = fs.mkdtempSync(path.join(os.tmpdir(), "claudia-slog-"));
});

afterEach(() => {
	vi.useRealTimers();
	fs.rmSync(dir, { recursive: true, force: true });
});

describe("createServerLog", () => {
	it("appends ISO timestamp, tag and key=value fields, creating the directory", () => {
		dir = path.join(dir, "nested");
		const log = createServerLog({ dir });
		log.write("start", { pid: 42, port: 48901, ok: true });
		log.write("shutdown", { reason: "SIGINT" });
		const [first, second] = lines();
		expect(first).toMatch(
			/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z start pid=42 port=48901 ok=true$/,
		);
		expect(second).toMatch(/ shutdown reason=SIGINT$/);
	});

	it("keeps one event on one line whatever the values hold", () => {
		const log = createServerLog({ dir });
		log.write("slow-hook", { session: "a b\nc", skip: undefined });
		expect(lines()).toHaveLength(1);
		expect(lines()[0]).not.toContain("skip=");
		expect(lines()[0]).toMatch(/session=a_b_c$/);
	});

	it("rotates to server.log.1 once the cap is exceeded and starts fresh", () => {
		const log = createServerLog({ dir, maxBytes: 200 });
		for (let i = 0; i < 20; i++) log.write("evt", { i });
		expect(fs.existsSync(`${logPath()}.1`)).toBe(true);
		expect(fs.statSync(logPath()).size).toBeLessThanOrEqual(200 + 100);
		// Rotating again overwrites the previous .1 instead of failing.
		for (let i = 0; i < 40; i++) log.write("evt", { i });
		expect(fs.existsSync(`${logPath()}.1`)).toBe(true);
		expect(fs.existsSync(`${logPath()}.2`)).toBe(false);
	});

	it("never throws when the directory cannot be written", () => {
		const blocker = path.join(dir, "file");
		fs.writeFileSync(blocker, "x");
		// A path below a regular file can never be created.
		const log = createServerLog({ dir: path.join(blocker, "sub") });
		expect(() => log.write("start", { pid: 1 })).not.toThrow();
	});
});

describe("startLoopStallMonitor", () => {
	it("logs the lag only when a tick runs more than the threshold late", () => {
		vi.useFakeTimers();
		const log = createServerLog({ dir });
		let clock = 0;
		const stop = startLoopStallMonitor(log, {
			intervalMs: 500,
			thresholdMs: 2000,
			now: () => clock,
		});
		clock = 500; // on time
		vi.advanceTimersByTime(500);
		clock = 500 + 500 + 3000; // tick arrives 3000 ms late
		vi.advanceTimersByTime(500);
		stop();
		const out = lines();
		expect(out).toHaveLength(1);
		expect(out[0]).toMatch(/ loop-stall lag_ms=3000$/);
	});
});
