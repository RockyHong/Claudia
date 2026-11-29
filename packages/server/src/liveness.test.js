import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLivenessMarker } from "./liveness.js";

let dir;
let marker;
const markerPath = () => path.join(dir, "running");

beforeEach(() => {
	dir = fs.mkdtempSync(path.join(os.tmpdir(), "claudia-live-"));
	vi.useFakeTimers();
});

afterEach(() => {
	marker?.stop();
	vi.useRealTimers();
	fs.rmSync(dir, { recursive: true, force: true });
});

describe("createLivenessMarker", () => {
	it("writes the marker on start and creates a missing directory", () => {
		dir = path.join(dir, "nested");
		marker = createLivenessMarker({ dir });
		marker.start();
		expect(fs.existsSync(markerPath())).toBe(true);
	});

	it("deletes the marker on stop", () => {
		marker = createLivenessMarker({ dir });
		marker.start();
		marker.stop();
		expect(fs.existsSync(markerPath())).toBe(false);
	});

	it("stop without a marker does not throw", () => {
		marker = createLivenessMarker({ dir });
		expect(() => marker.stop()).not.toThrow();
	});

	it("heartbeat re-writes a removed marker", () => {
		marker = createLivenessMarker({ dir, intervalMs: 10_000 });
		marker.start();
		fs.rmSync(markerPath());
		vi.advanceTimersByTime(10_000);
		expect(fs.existsSync(markerPath())).toBe(true);
	});

	it("stop halts the heartbeat", () => {
		marker = createLivenessMarker({ dir, intervalMs: 10_000 });
		marker.start();
		marker.stop();
		vi.advanceTimersByTime(30_000);
		expect(fs.existsSync(markerPath())).toBe(false);
	});

	it("heartbeat timer is unref'd so it never holds the process open", () => {
		const timer = { unref: vi.fn() };
		const spy = vi.spyOn(globalThis, "setInterval").mockReturnValue(timer);
		marker = createLivenessMarker({ dir });
		marker.start();
		expect(timer.unref).toHaveBeenCalled();
		spy.mockRestore();
	});

	it("a failing write never throws", () => {
		const blocker = path.join(dir, "file");
		fs.writeFileSync(blocker, "x");
		marker = createLivenessMarker({ dir: path.join(blocker, "sub") });
		expect(() => marker.start()).not.toThrow();
	});
});
