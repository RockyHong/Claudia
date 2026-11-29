// Server evidence log (~/.claudia/server.log): one metadata line per event —
// start, shutdown, slow hook answers, event-loop stalls. Never prompt text,
// tool input or payload content. Sync fs and a swallowed failure, as in
// liveness.js: the log must never take the server down or add an await.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const MAX_BYTES = 1024 * 1024;
const STALL_INTERVAL_MS = 500;
const STALL_THRESHOLD_MS = 2000;

function formatValue(value) {
	return String(value).replace(/\s+/g, "_");
}

export function createServerLog({
	dir = path.join(os.homedir(), ".claudia"),
	maxBytes = MAX_BYTES,
} = {}) {
	const logPath = path.join(dir, "server.log");

	function rotateIfFull() {
		try {
			if (fs.statSync(logPath).size < maxBytes) return;
		} catch {
			return; // No file yet.
		}
		fs.rmSync(`${logPath}.1`, { force: true });
		fs.renameSync(logPath, `${logPath}.1`);
	}

	function write(tag, fields = {}) {
		try {
			const parts = [new Date().toISOString(), tag];
			for (const [key, value] of Object.entries(fields)) {
				if (value !== undefined && value !== null) {
					parts.push(`${key}=${formatValue(value)}`);
				}
			}
			fs.mkdirSync(dir, { recursive: true });
			rotateIfFull();
			fs.appendFileSync(logPath, `${parts.join(" ")}\n`);
		} catch {
			// Best-effort: a log fault never reaches the server.
		}
	}

	return { write, path: logPath };
}

// A tick that arrives much later than its interval means something held the
// event loop. unref'd so the timer never keeps the process alive.
export function startLoopStallMonitor(
	log,
	{
		intervalMs = STALL_INTERVAL_MS,
		thresholdMs = STALL_THRESHOLD_MS,
		now = Date.now,
	} = {},
) {
	let last = now();
	const timer = setInterval(() => {
		const t = now();
		const lag = t - last - intervalMs;
		last = t;
		if (lag > thresholdMs) log.write("loop-stall", { lag_ms: lag });
	}, intervalMs);
	timer.unref();
	return () => clearInterval(timer);
}
